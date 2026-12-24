import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, X, AlertCircle } from 'lucide-react';

interface BarcodeScannerModalProps {
  title?: string;
  onScan: (code: string) => void;
  onClose: () => void;
}

export default function BarcodeScannerModal({
  title = 'Scan Product Barcode',
  onScan,
  onClose
}: BarcodeScannerModalProps) {
  const containerIdRef = useRef(`barcode-reader-${Math.random().toString(36).slice(2, 8)}`);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    let active = true;
    const scanner = new Html5Qrcode(containerIdRef.current);
    scannerRef.current = scanner;

    const startScanner = async () => {
      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 240, height: 140 },
            aspectRatio: 1.3333
          },
          (decodedText) => {
            if (!active || handledRef.current) return;
            const trimmed = decodedText.trim();
            if (!trimmed) return;
            handledRef.current = true;
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate(60);
              } catch {
                // ignore
              }
            }
            scanner
              .stop()
              .catch(() => {})
              .finally(() => onScanRef.current(trimmed));
          },
          () => {
            // Frame scan miss is normal; stay silent
          }
        );
        if (active) setStarting(false);
      } catch (err) {
        if (active) {
          setStarting(false);
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
            setErrorMsg('Camera permission denied. Allow camera access or type the barcode below.');
          } else {
            setErrorMsg('No camera detected on this device. You can type or paste the barcode below.');
          }
        }
      }
    };

    startScanner();

    return () => {
      active = false;
      const instance = scannerRef.current;
      if (instance && instance.isScanning) {
        instance.stop().catch(() => {}).finally(() => {
          try {
            instance.clear();
          } catch {
            // ignore
          }
        });
      }
    };
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onScan(cleaned);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">{title}</h3>
              <p className="text-[11px] text-slate-500">Point your rear camera at any EAN, UPC, or QR code</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative bg-slate-950 rounded-xl overflow-hidden min-h-[240px] flex items-center justify-center">
            <div id={containerIdRef.current} className="w-full" />
            {starting && !errorMsg && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 text-white gap-2">
                <div className="w-7 h-7 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-slate-300">Starting camera…</p>
              </div>
            )}
            {errorMsg && (
              <div className="p-5 text-center space-y-2">
                <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                <p className="text-xs text-slate-200 leading-relaxed max-w-xs mx-auto">{errorMsg}</p>
              </div>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5 text-slate-400" />
              Or enter barcode manually
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="e.g. 6001234567890"
                className="flex-1 px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                Use
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
