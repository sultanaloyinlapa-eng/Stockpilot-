import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '25mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// -------------------------------------------------------------
// GEMINI AI INTEGRATIONS (Server-side only)
// -------------------------------------------------------------
function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

// 1. Analyze Docs & Files (PDF, DOCX, XLSX, PPTX, TXT, CSV, Images) using gemini-4-hydrogen
app.post('/api/gemini/analyze-document', async (req, res) => {
  try {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Document analysis service is not configured yet. Please add GEMINI_API_KEY in Secrets.'
      });
    }

    const { fileData, mimeType, fileName, prompt, extractProducts } = req.body || {};
    if (!fileData || typeof fileData !== 'string') {
      return res.status(400).json({ error: 'Please upload a file to analyze' });
    }

    const resolvedMime =
      typeof mimeType === 'string' && mimeType.trim() ? mimeType.trim() : 'application/pdf';
    const isImage = resolvedMime.startsWith('image/');
    const safeFileName = typeof fileName === 'string' ? fileName.slice(0, 120) : 'uploaded document';
    const safePrompt = typeof prompt === 'string' ? prompt.slice(0, 2000) : '';

    const contentBlock: any = isImage
      ? { type: 'image', mime_type: resolvedMime, data: fileData }
      : { type: 'document', mime_type: resolvedMime, data: fileData };

    if (extractProducts) {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          contentBlock,
          {
            type: 'text',
            text:
              safePrompt ||
              `Extract all retail inventory products, prices, and quantities from "${safeFileName}". Return structured product items ready for a Nigerian retail shop (costs/prices in Naira).`
          }
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string', description: 'Brief summary of the uploaded document.' },
              products: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    category: { type: 'string' },
                    purchaseCost: { type: 'number' },
                    sellingPrice: { type: 'number' },
                    quantity: { type: 'integer' },
                    minStockLevel: { type: 'integer' }
                  },
                  required: ['name', 'category', 'purchaseCost', 'sellingPrice', 'quantity']
                }
              }
            },
            required: ['summary', 'products']
          }
        },
        store: false
      });

      let parsed: { summary?: string; products?: any[] } = { summary: '', products: [] };
      try {
        parsed = JSON.parse(interaction.output_text || '{"summary":"","products":[]}');
      } catch {
        parsed = { summary: interaction.output_text || '', products: [] };
      }
      return res.json({
        analysis: parsed.summary || '',
        extractedProducts: Array.isArray(parsed.products) ? parsed.products : []
      });
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: [
        contentBlock,
        {
          type: 'text',
          text:
            safePrompt ||
            `Analyze "${safeFileName}" carefully. Summarize key points, extract financial totals, product pricing, supplier details, and actionable recommendations grounded strictly in the document.`
        }
      ],
      store: false
    });

    return res.json({ analysis: interaction.output_text || 'No analysis returned.' });
  } catch (err: any) {
    console.error('Gemini Document Analysis Error:', err);
    return res.status(500).json({ error: err?.message || 'Failed to analyze document.' });
  }
});

// 2. Deep Research Agent (Start background job + Poll endpoint)
app.post('/api/gemini/deep-research', async (req, res) => {
  try {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Market research service is not configured yet. Please add GEMINI_API_KEY in Secrets.'
      });
    }

    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 1000) : '';
    if (!topic) {
      return res.status(400).json({ error: 'Please enter a research topic' });
    }

    const interaction = await ai.interactions.create({
      agent: 'deep-research-preview-04-2026',
      input: topic,
      agent_config: {
        type: 'deep-research',
        thinking_summaries: 'auto'
      },
      background: true
    });

    return res.json({ interactionId: interaction.id, status: interaction.status });
  } catch (err: any) {
    console.error('Gemini Deep Research Start Error:', err);
    return res.status(500).json({ error: err?.message || 'Failed to start research.' });
  }
});

app.get('/api/gemini/deep-research/:interactionId', async (req, res) => {
  try {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Market research service is not configured yet.'
      });
    }

    const interactionId = String(req.params.interactionId || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,200}$/.test(interactionId)) {
      return res.status(400).json({ error: 'Invalid research job ID.' });
    }

    const result = await ai.interactions.get(interactionId);

    let fullOutput = '';
    const progressSteps: string[] = [];
    const citations: { title?: string; url: string }[] = [];

    for (const step of result.steps ?? []) {
      if (step.type === 'thought' && Array.isArray(step.summary)) {
        const thoughtText = step.summary
          .filter((c: any) => c.type === 'text')
          .map((c: any) => c.text)
          .join('');
        if (thoughtText) progressSteps.push(thoughtText);
      } else if (step.type === 'google_search_call') {
        progressSteps.push('Searching web sources...');
      } else if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block.type === 'text' && block.text) {
            fullOutput += block.text;
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && typeof ann.url === 'string') {
                if (
                  (ann.url.startsWith('https://') || ann.url.startsWith('http://')) &&
                  !citations.some((c) => c.url === ann.url)
                ) {
                  citations.push({ title: ann.title, url: ann.url });
                }
              }
            }
          }
        }
      }
    }

    return res.json({
      status: result.status,
      error: (result as any).error,
      progressSteps,
      citations,
      research: fullOutput || result.output_text || ''
    });
  } catch (err: any) {
    console.error('Gemini Deep Research Poll Error:', err);
    return res.status(500).json({ error: err?.message || 'Failed to check research status.' });
  }
});

// 3. Smart Search & Match (using gemini-embedding-2)
app.post('/api/gemini/smart-search', async (req, res) => {
  try {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Photo lookup service is not configured yet. Please add GEMINI_API_KEY in Secrets.'
      });
    }

    const { query, imageBase64, imageMimeType, products } = req.body || {};
    if ((!query && !imageBase64) || !Array.isArray(products)) {
      return res.status(400).json({ error: 'Search query or image and products list are required' });
    }
    if (products.length === 0) {
      return res.json({ results: [] });
    }

    const safeQuery = typeof query === 'string' ? query.slice(0, 300) : '';
    const safeProducts = products.slice(0, 150);

    const queryContents: any =
      typeof imageBase64 === 'string' && imageBase64
        ? [
            ...(safeQuery ? [safeQuery] : []),
            {
              inlineData: {
                data: imageBase64,
                mimeType: typeof imageMimeType === 'string' ? imageMimeType : 'image/jpeg'
              }
            }
          ]
        : safeQuery;

    const queryEmbedResult = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: queryContents
    });
    const queryVector = queryEmbedResult.embeddings?.[0]?.values || [];

    const scored = await Promise.all(
      safeProducts.map(async (p: any) => {
        try {
          const pName = String(p?.name || '').slice(0, 140);
          const pCategory = String(p?.category || '').slice(0, 80);
          const pContents: any = [`${pName} — Category: ${pCategory}`];
          if (typeof p?.imageUrl === 'string' && p.imageUrl.startsWith('data:image/')) {
            const [meta, b64] = p.imageUrl.split(',');
            const mimeMatch = meta.match(/data:(.*?);/);
            if (b64 && mimeMatch) {
              pContents.push({ inlineData: { data: b64, mimeType: mimeMatch[1] } });
            }
          }
          const pEmbed = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: pContents
          });
          const pVector = pEmbed.embeddings?.[0]?.values || [];

          let dot = 0;
          let normQ = 0;
          let normP = 0;
          for (let i = 0; i < queryVector.length; i++) {
            dot += (queryVector[i] || 0) * (pVector[i] || 0);
            normQ += (queryVector[i] || 0) ** 2;
            normP += (pVector[i] || 0) ** 2;
          }
          const score = normQ && normP ? dot / (Math.sqrt(normQ) * Math.sqrt(normP)) : 0;
          return { id: p.id, name: pName, category: pCategory, score };
        } catch {
          const qLower = safeQuery.toLowerCase();
          const pName = String(p?.name || '');
          const pCategory = String(p?.category || '');
          const match =
            qLower && (pName.toLowerCase().includes(qLower) || pCategory.toLowerCase().includes(qLower));
          return { id: p.id, name: pName, category: pCategory, score: match ? 1.0 : 0.0 };
        }
      })
    );

    scored.sort((a, b) => b.score - a.score);
    const qLower = safeQuery.toLowerCase();
    return res.json({
      results: scored.filter(
        (s) =>
          s.score > 0.25 ||
          (qLower && (s.name.toLowerCase().includes(qLower) || s.category.toLowerCase().includes(qLower)))
      )
    });
  } catch (err: any) {
    console.error('Smart Search Error:', err);
    return res.status(500).json({ error: err?.message || 'Smart search failed' });
  }
});

// Return clean JSON 404 for unknown /api routes instead of falling through to index.html
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

async function createDevViteServer(vite: typeof import('vite')) {
  return vite.createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [
      {
        name: 'disable-vite-hmr-client-ws',
        enforce: 'pre',
        transform(code, id) {
          if (id.includes('vite/dist/client/client.mjs')) {
            const patched = code
              .replace(/async connect\(handlers\)\s*\{/, 'async connect(_handlers) { return; ')
              .replace('ws.send(JSON.stringify(data));', 'ws?.send(JSON.stringify(data));')
              .replace('await wsTransport.disconnect();', 'return;')
              .replace('wsTransport.send(data);', 'return;');
            return { code: patched, map: null };
          }
          return null;
        }
      }
    ]
  });
}

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await import('vite');
    const viteServer = await createDevViteServer(vite);
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          setHeaders(res, filePath) {
            const base = path.basename(filePath);
            if (
              base === 'index.html' ||
              base === 'sw.js' ||
              base === 'registerSW.js' ||
              base === 'version.json' ||
              base === 'manifest.webmanifest'
            ) {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            }
          }
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    } else {
      try {
        const vite = await import('vite');
        const viteServer = await createDevViteServer(vite);
        app.use(viteServer.middlewares);
      } catch {
        app.get('*', (_req, res) => {
          res.send('StockPilot API & Server running.');
        });
      }
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`StockPilot server running on http://0.0.0.0:${port}`);
  });
}

startServer();
