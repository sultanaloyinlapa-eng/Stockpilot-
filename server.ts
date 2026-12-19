import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '25mb' }));

// Clean database file in writable /tmp directory — starts completely empty with zero fake data
const DATA_FILE = path.resolve('/tmp', 'stockpilot_clean_db.json');

interface DbSchema {
  users: any[];
  businesses: any[];
  products: any[];
  stock_movements: any[];
  sales: any[];
  sale_items: any[];
  expenses: any[];
  suppliers: any[];
  supplier_purchases: any[];
  supplier_payments: any[];
  notifications: any[];
}

const emptyDb: DbSchema = {
  users: [],
  businesses: [],
  products: [],
  stock_movements: [],
  sales: [],
  sale_items: [],
  expenses: [],
  suppliers: [],
  supplier_purchases: [],
  supplier_payments: [],
  notifications: []
};

function readDb(): DbSchema {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(data);
      return {
        ...emptyDb,
        ...parsed,
        supplier_payments: parsed.supplier_payments || []
      };
    }
  } catch (e) {
    console.error('Error reading DB', e);
  }
  return { ...emptyDb };
}

function writeDb(db: DbSchema) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (e) {
    console.error('Error writing DB', e);
  }
}

if (!fs.existsSync(DATA_FILE)) {
  writeDb(emptyDb);
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Auth: Login & Signup
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const db = readDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === normalizedEmail && u.password === password
  );
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const business = db.businesses.find((b) => b.id === user.businessId);
  if (!business) {
    return res.status(404).json({ error: 'Business workspace not found' });
  }
  const { password: _pw, ...safeUser } = user;
  res.json({ user: safeUser, business });
});

app.post('/api/auth/signup', (req, res) => {
  const { email, password, fullName, businessName, businessType, phone, address, plan } = req.body;
  if (!email || !password || !fullName || !businessName) {
    return res.status(400).json({ error: 'Full name, business name, email, and password are required' });
  }
  const db = readDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  if (db.users.find((u) => u.email.toLowerCase() === normalizedEmail)) {
    return res.status(400).json({ error: 'Email is already registered' });
  }

  const businessId = 'biz_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
  const userId = 'usr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);

  const newBusiness = {
    id: businessId,
    name: String(businessName).trim(),
    businessType: businessType || 'Provision Store',
    phone: phone ? String(phone).trim() : '',
    address: address ? String(address).trim() : '',
    plan: plan || 'free',
    ownerId: userId,
    createdAt: new Date().toISOString()
  };

  const newUser = {
    id: userId,
    email: normalizedEmail,
    password: String(password),
    fullName: String(fullName).trim(),
    businessId
  };

  db.businesses.push(newBusiness);
  db.users.push(newUser);
  writeDb(db);

  const { password: _pw, ...safeUser } = newUser;
  res.json({ user: safeUser, business: newBusiness });
});

// Update Business Profile & Plan
app.put('/api/business/:businessId', (req, res) => {
  const { businessId } = req.params;
  const { name, businessType, phone, address, plan } = req.body;
  const db = readDb();
  const biz = db.businesses.find((b) => b.id === businessId);
  if (!biz) return res.status(404).json({ error: 'Business not found' });

  if (name !== undefined) biz.name = String(name).trim();
  if (businessType !== undefined) biz.businessType = businessType;
  if (phone !== undefined) biz.phone = String(phone).trim();
  if (address !== undefined) biz.address = String(address).trim();
  if (plan !== undefined) biz.plan = plan;

  writeDb(db);
  res.json(biz);
});

// Update User Password
app.put('/api/auth/password', (req, res) => {
  const { userId, currentPassword, newPassword } = req.body;
  const db = readDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.password !== currentPassword) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  if (!newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  user.password = String(newPassword);
  writeDb(db);
  res.json({ success: true });
});

// Get Business Data Bundle (Multi-tenant isolated by businessId)
app.get('/api/data/:businessId', (req, res) => {
  const { businessId } = req.params;
  const db = readDb();
  const business = db.businesses.find((b) => b.id === businessId);
  if (!business) return res.status(404).json({ error: 'Business not found' });

  const bizSales = db.sales.filter((s) => s.businessId === businessId);
  const bizSaleIds = new Set(bizSales.map((s) => s.id));

  res.json({
    business,
    products: db.products.filter((p) => p.businessId === businessId),
    stockMovements: db.stock_movements.filter((m) => m.businessId === businessId),
    sales: bizSales,
    saleItems: db.sale_items.filter((si) => bizSaleIds.has(si.saleId)),
    expenses: db.expenses.filter((e) => e.businessId === businessId),
    suppliers: db.suppliers.filter((sup) => sup.businessId === businessId),
    supplierPurchases: db.supplier_purchases.filter((sp) => sp.businessId === businessId),
    supplierPayments: db.supplier_payments.filter((pay) => pay.businessId === businessId),
    notifications: db.notifications.filter((n) => n.businessId === businessId)
  });
});

// Products CRUD
app.post('/api/products', (req, res) => {
  const { businessId, name, category, purchaseCost, sellingPrice, quantity, minStockLevel, imageUrl } = req.body;
  if (!businessId || !name) {
    return res.status(400).json({ error: 'Business ID and product name are required' });
  }
  const db = readDb();
  const newProduct = {
    id: 'prod_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
    businessId,
    name: String(name).trim(),
    category: category ? String(category).trim() : 'General',
    purchaseCost: Number(purchaseCost) || 0,
    selling_price: Number(sellingPrice) || 0,
    quantity: Math.max(0, Number(quantity) || 0),
    minStockLevel: Math.max(0, Number(minStockLevel) || 5),
    imageUrl: imageUrl || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  db.products.push(newProduct);

  if (newProduct.quantity > 0) {
    db.stock_movements.push({
      id: 'mov_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      businessId,
      productId: newProduct.id,
      type: 'purchase',
      quantityChange: newProduct.quantity,
      previousQty: 0,
      newQty: newProduct.quantity,
      unitCost: newProduct.purchaseCost,
      note: 'Initial product creation',
      supplierId: null,
      createdAt: new Date().toISOString()
    });
  }

  if (newProduct.quantity <= newProduct.minStockLevel) {
    db.notifications.push({
      id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      businessId,
      type: newProduct.quantity === 0 ? 'out_of_stock' : 'low_stock',
      message: `${newProduct.name} is ${newProduct.quantity === 0 ? 'out of stock' : 'running low'} (${newProduct.quantity} remaining).`,
      isRead: false,
      createdAt: new Date().toISOString()
    });
  }

  writeDb(db);
  res.json(newProduct);
});

// Bulk Product Upload (for user CSV/document imports)
app.post('/api/products/bulk', (req, res) => {
  const { businessId, items } = req.body;
  if (!businessId || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Business ID and an array of products are required' });
  }
  const db = readDb();
  const createdProducts: any[] = [];

  for (const item of items) {
    if (!item.name || !String(item.name).trim()) continue;
    const prodId = 'prod_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const qty = Math.max(0, Number(item.quantity) || 0);
    const cost = Math.max(0, Number(item.purchaseCost) || 0);
    const price = Math.max(0, Number(item.sellingPrice ?? item.selling_price) || 0);
    const minLevel = Math.max(0, Number(item.minStockLevel) || 5);

    const newProduct = {
      id: prodId,
      businessId,
      name: String(item.name).trim(),
      category: item.category ? String(item.category).trim() : 'General',
      purchaseCost: cost,
      selling_price: price,
      quantity: qty,
      minStockLevel: minLevel,
      imageUrl: item.imageUrl || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.products.push(newProduct);
    createdProducts.push(newProduct);

    if (qty > 0) {
      db.stock_movements.push({
        id: 'mov_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        businessId,
        productId: prodId,
        type: 'purchase',
        quantityChange: qty,
        previousQty: 0,
        newQty: qty,
        unitCost: cost,
        note: 'Bulk inventory import',
        supplierId: null,
        createdAt: new Date().toISOString()
      });
    }

    if (qty <= minLevel) {
      db.notifications.push({
        id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        businessId,
        type: qty === 0 ? 'out_of_stock' : 'low_stock',
        message: `${newProduct.name} is ${qty === 0 ? 'out of stock' : 'running low'} (${qty} remaining).`,
        isRead: false,
        createdAt: new Date().toISOString()
      });
    }
  }

  writeDb(db);
  res.json({ importedCount: createdProducts.length, products: createdProducts });
});

app.put('/api/products/:id', (req, res) => {
  const { id } = req.params;
  const { name, category, purchaseCost, sellingPrice, quantity, minStockLevel, imageUrl } = req.body;
  const db = readDb();
  const prod = db.products.find((p) => p.id === id);
  if (!prod) return res.status(404).json({ error: 'Product not found' });

  prod.name = name !== undefined ? String(name).trim() : prod.name;
  prod.category = category !== undefined ? String(category).trim() : prod.category;
  prod.purchaseCost = purchaseCost !== undefined ? Number(purchaseCost) : prod.purchaseCost;
  prod.selling_price = sellingPrice !== undefined ? Number(sellingPrice) : prod.selling_price;
  prod.minStockLevel = minStockLevel !== undefined ? Number(minStockLevel) : prod.minStockLevel;
  if (imageUrl !== undefined) prod.imageUrl = imageUrl;

  if (quantity !== undefined && Number(quantity) !== prod.quantity) {
    const newQty = Math.max(0, Number(quantity));
    const diff = newQty - prod.quantity;
    db.stock_movements.push({
      id: 'mov_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      businessId: prod.businessId,
      productId: prod.id,
      type: 'adjustment',
      quantityChange: diff,
      previousQty: prod.quantity,
      newQty,
      unitCost: prod.purchaseCost,
      note: 'Manual inventory edit',
      supplierId: null,
      createdAt: new Date().toISOString()
    });
    prod.quantity = newQty;
  }
  prod.updatedAt = new Date().toISOString();

  writeDb(db);
  res.json(prod);
});

app.delete('/api/products/:id', (req, res) => {
  const { id } = req.params;
  const db = readDb();
  db.products = db.products.filter((p) => p.id !== id);
  writeDb(db);
  res.json({ success: true });
});

// Record Sale (Atomic Stock Deduction + COGS Snapshot)
app.post('/api/sales', (req, res) => {
  const { businessId, items, paymentMethod, customerName } = req.body;
  const db = readDb();

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No items in sale cart' });
  }

  // Validate stock availability first
  for (const item of items) {
    const prod = db.products.find((p) => p.id === item.productId && p.businessId === businessId);
    if (!prod) {
      return res.status(400).json({ error: `Product not found: ${item.productId}` });
    }
    if (item.quantity <= 0) {
      return res.status(400).json({ error: `Invalid quantity for ${prod.name}` });
    }
    if (prod.quantity < item.quantity) {
      return res.status(400).json({
        error: `Insufficient stock for ${prod.name}. Available: ${prod.quantity}, Requested: ${item.quantity}`
      });
    }
  }

  const saleId = 'sale_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5);
  const receiptNumber = 'RCP-' + Math.floor(100000 + Math.random() * 900000);
  let totalAmount = 0;
  let totalCost = 0;
  const createdSaleItems: any[] = [];

  for (const item of items) {
    const prod = db.products.find((p) => p.id === item.productId && p.businessId === businessId);
    const unitCostSnapshot = prod.purchaseCost;
    const unitPriceSnapshot = prod.selling_price;
    const subtotal = unitPriceSnapshot * item.quantity;
    const costSubtotal = unitCostSnapshot * item.quantity;

    totalAmount += subtotal;
    totalCost += costSubtotal;

    const previousQty = prod.quantity;
    prod.quantity -= item.quantity;
    prod.updatedAt = new Date().toISOString();

    const saleItemId = 'sitem_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    createdSaleItems.push({
      id: saleItemId,
      saleId,
      productId: prod.id,
      productName: prod.name,
      quantity: item.quantity,
      unitCostSnapshot,
      unitPriceSnapshot,
      subtotal
    });

    db.stock_movements.push({
      id: 'mov_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      businessId,
      productId: prod.id,
      type: 'sale',
      quantityChange: -item.quantity,
      previousQty,
      newQty: prod.quantity,
      unitCost: unitCostSnapshot,
      note: `Sold via receipt ${receiptNumber}`,
      supplierId: null,
      createdAt: new Date().toISOString()
    });

    if (prod.quantity <= prod.minStockLevel) {
      db.notifications.push({
        id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
        businessId,
        type: prod.quantity === 0 ? 'out_of_stock' : 'low_stock',
        message: `${prod.name} is now ${prod.quantity === 0 ? 'out of stock' : `low on stock (${prod.quantity} left)`}.`,
        isRead: false,
        createdAt: new Date().toISOString()
      });
    }
  }

  const newSale = {
    id: saleId,
    businessId,
    receiptNumber,
    totalAmount,
    totalCost,
    paymentMethod: paymentMethod || 'Cash',
    customerName: customerName && String(customerName).trim() ? String(customerName).trim() : 'Walk-in Customer',
    createdAt: new Date().toISOString()
  };

  db.sales.push(newSale);
  db.sale_items.push(...createdSaleItems);

  db.notifications.push({
    id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
    businessId,
    type: 'sale',
    message: `Sale ${receiptNumber} completed: ₦${totalAmount.toLocaleString('en-NG')}`,
    isRead: false,
    createdAt: new Date().toISOString()
  });

  writeDb(db);
  res.json({ sale: newSale, items: createdSaleItems });
});

// Stock Adjustments / Restocks
app.post('/api/stock/adjust', (req, res) => {
  const { businessId, productId, type, quantityChange, unitCost, note, supplierId } = req.body;
  const db = readDb();
  const prod = db.products.find((p) => p.id === productId && p.businessId === businessId);
  if (!prod) return res.status(404).json({ error: 'Product not found' });

  const previousQty = prod.quantity;
  const change = Number(quantityChange) || 0;
  let newQty = previousQty;
  let effectiveChange = change;

  if (type === 'damaged') {
    const deduct = Math.abs(change);
    newQty = Math.max(0, previousQty - deduct);
    effectiveChange = newQty - previousQty;
  } else {
    newQty = Math.max(0, previousQty + change);
    effectiveChange = newQty - previousQty;
  }

  prod.quantity = newQty;
  if (unitCost !== undefined && Number(unitCost) > 0) {
    prod.purchaseCost = Number(unitCost);
  }
  prod.updatedAt = new Date().toISOString();

  const movement = {
    id: 'mov_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
    businessId,
    productId,
    type: type || 'adjustment',
    quantityChange: effectiveChange,
    previousQty,
    newQty,
    unitCost: prod.purchaseCost,
    note: note || 'Stock adjustment',
    supplierId: supplierId || null,
    createdAt: new Date().toISOString()
  };

  db.stock_movements.push(movement);

  if (newQty <= prod.minStockLevel) {
    db.notifications.push({
      id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      businessId,
      type: newQty === 0 ? 'out_of_stock' : 'low_stock',
      message: `${prod.name} stock updated (${newQty} remaining).`,
      isRead: false,
      createdAt: new Date().toISOString()
    });
  } else {
    db.notifications.push({
      id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      businessId,
      type: 'adjustment',
      message: `${prod.name} stock adjusted by ${effectiveChange >= 0 ? `+${effectiveChange}` : effectiveChange} (now ${newQty}).`,
      isRead: false,
      createdAt: new Date().toISOString()
    });
  }

  writeDb(db);
  res.json({ product: prod, movement });
});

// Expenses CRUD
app.post('/api/expenses', (req, res) => {
  const { businessId, category, amount, description, expenseDate } = req.body;
  if (!businessId || !amount) {
    return res.status(400).json({ error: 'Business ID and amount are required' });
  }
  const db = readDb();
  const newExpense = {
    id: 'exp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
    businessId,
    category: category || 'Other',
    amount: Math.max(0, Number(amount) || 0),
    description: description ? String(description).trim() : '',
    expenseDate: expenseDate || new Date().toISOString().split('T')[0],
    createdAt: new Date().toISOString()
  };
  db.expenses.push(newExpense);
  writeDb(db);
  res.json(newExpense);
});

app.put('/api/expenses/:id', (req, res) => {
  const { id } = req.params;
  const { category, amount, description, expenseDate } = req.body;
  const db = readDb();
  const exp = db.expenses.find((e) => e.id === id);
  if (!exp) return res.status(404).json({ error: 'Expense not found' });

  if (category !== undefined) exp.category = category;
  if (amount !== undefined) exp.amount = Math.max(0, Number(amount) || 0);
  if (description !== undefined) exp.description = String(description).trim();
  if (expenseDate !== undefined) exp.expenseDate = expenseDate;

  writeDb(db);
  res.json(exp);
});

app.delete('/api/expenses/:id', (req, res) => {
  const { id } = req.params;
  const db = readDb();
  db.expenses = db.expenses.filter((e) => e.id !== id);
  writeDb(db);
  res.json({ success: true });
});

// Suppliers, Purchases & Payments
app.post('/api/suppliers', (req, res) => {
  const { businessId, name, phone, email, address } = req.body;
  if (!businessId || !name) {
    return res.status(400).json({ error: 'Supplier name is required' });
  }
  const db = readDb();
  const newSupplier = {
    id: 'sup_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
    businessId,
    name: String(name).trim(),
    phone: phone ? String(phone).trim() : '',
    email: email ? String(email).trim() : '',
    address: address ? String(address).trim() : '',
    outstandingBalance: 0,
    createdAt: new Date().toISOString()
  };
  db.suppliers.push(newSupplier);
  writeDb(db);
  res.json(newSupplier);
});

app.put('/api/suppliers/:id', (req, res) => {
  const { id } = req.params;
  const { name, phone, email, address } = req.body;
  const db = readDb();
  const sup = db.suppliers.find((s) => s.id === id);
  if (!sup) return res.status(404).json({ error: 'Supplier not found' });

  if (name !== undefined) sup.name = String(name).trim();
  if (phone !== undefined) sup.phone = String(phone).trim();
  if (email !== undefined) sup.email = String(email).trim();
  if (address !== undefined) sup.address = String(address).trim();

  writeDb(db);
  res.json(sup);
});

app.post('/api/supplier-purchases', (req, res) => {
  const { businessId, supplierId, totalAmount, amountPaid, note, purchaseDate, productId, restockQty } = req.body;
  const db = readDb();
  const sup = db.suppliers.find((s) => s.id === supplierId && s.businessId === businessId);
  if (!sup) return res.status(404).json({ error: 'Supplier not found' });

  const total = Math.max(0, Number(totalAmount) || 0);
  const paid = Math.max(0, Number(amountPaid) || 0);
  const balanceDue = Math.max(0, total - paid);

  const spurchase = {
    id: 'spurch_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
    businessId,
    supplierId,
    totalAmount: total,
    amountPaid: paid,
    balanceDue,
    note: note ? String(note).trim() : '',
    purchaseDate: purchaseDate || new Date().toISOString().split('T')[0],
    createdAt: new Date().toISOString()
  };

  sup.outstandingBalance += balanceDue;
  db.supplier_purchases.push(spurchase);

  // Optionally restock linked product
  if (productId && Number(restockQty) > 0) {
    const prod = db.products.find((p) => p.id === productId && p.businessId === businessId);
    if (prod) {
      const prev = prod.quantity;
      const qty = Number(restockQty);
      prod.quantity += qty;
      prod.updatedAt = new Date().toISOString();
      db.stock_movements.push({
        id: 'mov_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
        businessId,
        productId: prod.id,
        type: 'purchase',
        quantityChange: qty,
        previousQty: prev,
        newQty: prod.quantity,
        unitCost: prod.purchaseCost,
        note: `Supplier purchase from ${sup.name}${note ? ` (${note})` : ''}`,
        supplierId: sup.id,
        createdAt: new Date().toISOString()
      });
    }
  }

  writeDb(db);
  res.json({ supplierPurchase: spurchase, supplier: sup });
});

app.post('/api/suppliers/payment', (req, res) => {
  const { businessId, supplierId, amount, note, paymentDate } = req.body;
  const db = readDb();
  const sup = db.suppliers.find((s) => s.id === supplierId && s.businessId === businessId);
  if (!sup) return res.status(404).json({ error: 'Supplier not found' });

  const payAmount = Math.max(0, Number(amount) || 0);
  if (payAmount <= 0) {
    return res.status(400).json({ error: 'Payment amount must be greater than 0' });
  }

  sup.outstandingBalance = Math.max(0, sup.outstandingBalance - payAmount);

  const payment = {
    id: 'spay_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
    businessId,
    supplierId,
    amount: payAmount,
    note: note ? String(note).trim() : 'Balance settlement',
    paymentDate: paymentDate || new Date().toISOString().split('T')[0],
    createdAt: new Date().toISOString()
  };

  db.supplier_payments.push(payment);
  writeDb(db);
  res.json({ payment, supplier: sup });
});

app.post('/api/notifications/read-all', (req, res) => {
  const { businessId } = req.body;
  const db = readDb();
  db.notifications.forEach((n) => {
    if (n.businessId === businessId) n.isRead = true;
  });
  writeDb(db);
  res.json({ success: true });
});

// -------------------------------------------------------------
// GEMINI AI INTEGRATIONS (Server-side only)
// -------------------------------------------------------------
function getAiClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || '',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

// 1. Analyze Docs & Files (PDF, DOCX, XLSX, PPTX, TXT, CSV, Images) using gemini-4-hydrogen
app.post('/api/gemini/analyze-document', async (req, res) => {
  try {
    const { fileData, mimeType, fileName, prompt, extractProducts } = req.body;
    if (!fileData) {
      return res.status(400).json({ error: 'Please upload a file to analyze' });
    }

    const ai = getAiClient();
    const resolvedMime = mimeType || 'application/pdf';
    const isImage = resolvedMime.startsWith('image/');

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
              prompt ||
              `Extract all retail inventory products, prices, and quantities from "${fileName || 'uploaded document'}". Return structured product items ready for a Nigerian retail shop (costs/prices in Naira).`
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

      const parsed = JSON.parse(interaction.output_text || '{"summary":"","products":[]}');
      return res.json({ analysis: parsed.summary, extractedProducts: parsed.products || [] });
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: [
        contentBlock,
        {
          type: 'text',
          text:
            prompt ||
            `Analyze "${fileName || 'this uploaded file'}" carefully. Summarize key points, extract financial totals, product pricing, supplier details, and actionable recommendations grounded strictly in the document.`
        }
      ],
      store: false
    });

    res.json({ analysis: interaction.output_text || 'No analysis returned.' });
  } catch (err: any) {
    console.error('Gemini Document Analysis Error:', err);
    res.status(500).json({ error: err.message || 'Failed to analyze document with Gemini' });
  }
});

// 2. Deep Research Agent (Start background job + Poll endpoint)
app.post('/api/gemini/deep-research', async (req, res) => {
  try {
    const { topic } = req.body;
    if (!topic || !String(topic).trim()) {
      return res.status(400).json({ error: 'Please enter a research topic' });
    }
    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      agent: 'deep-research-preview-04-2026',
      input: String(topic).trim(),
      agent_config: {
        type: 'deep-research',
        thinking_summaries: 'auto'
      },
      background: true
    });

    res.json({ interactionId: interaction.id, status: interaction.status });
  } catch (err: any) {
    console.error('Gemini Deep Research Start Error:', err);
    res.status(500).json({ error: err.message || 'Failed to start deep research agent' });
  }
});

app.get('/api/gemini/deep-research/:interactionId', async (req, res) => {
  try {
    const { interactionId } = req.params;
    const ai = getAiClient();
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
              if (ann.type === 'url_citation' && ann.url) {
                if (!citations.some((c) => c.url === ann.url)) {
                  citations.push({ title: ann.title, url: ann.url });
                }
              }
            }
          }
        }
      }
    }

    res.json({
      status: result.status,
      error: (result as any).error,
      progressSteps,
      citations,
      research: fullOutput || result.output_text || ''
    });
  } catch (err: any) {
    console.error('Gemini Deep Research Poll Error:', err);
    res.status(500).json({ error: err.message || 'Failed to poll deep research status' });
  }
});

// 3. Smart Search & Match (using gemini-embedding-2)
app.post('/api/gemini/smart-search', async (req, res) => {
  try {
    const { query, imageBase64, imageMimeType, products } = req.body;
    if ((!query && !imageBase64) || !Array.isArray(products)) {
      return res.status(400).json({ error: 'Search query or image and products list are required' });
    }
    if (products.length === 0) {
      return res.json({ results: [] });
    }

    const ai = getAiClient();
    const queryContents: any = imageBase64
      ? [
          ...(query ? [query] : []),
          { inlineData: { data: imageBase64, mimeType: imageMimeType || 'image/jpeg' } }
        ]
      : query;

    const queryEmbedResult = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: queryContents
    });
    const queryVector = queryEmbedResult.embeddings?.[0]?.values || [];

    const scored = await Promise.all(
      products.map(async (p: any) => {
        try {
          const pContents: any = [`${p.name} — Category: ${p.category}`];
          if (p.imageUrl && p.imageUrl.startsWith('data:image/')) {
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
          return { ...p, score };
        } catch {
          const qLower = String(query || '').toLowerCase();
          const match =
            qLower &&
            (p.name.toLowerCase().includes(qLower) || p.category.toLowerCase().includes(qLower));
          return { ...p, score: match ? 1.0 : 0.0 };
        }
      })
    );

    scored.sort((a, b) => b.score - a.score);
    const qLower = String(query || '').toLowerCase();
    res.json({
      results: scored.filter(
        (s) =>
          s.score > 0.25 ||
          (qLower && (s.name.toLowerCase().includes(qLower) || s.category.toLowerCase().includes(qLower)))
      )
    });
  } catch (err: any) {
    console.error('Smart Search Error:', err);
    res.status(500).json({ error: err.message || 'Smart search failed' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await import('vite');
    const viteServer = await vite.createServer({
      server: { middlewareMode: true, hmr: false }
    });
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
        const viteServer = await vite.createServer({
          server: { middlewareMode: true, hmr: false }
        });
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
