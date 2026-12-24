import React, { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { CheckCircle2, Cloud, CloudOff, Download, RefreshCw, Smartphone, Trash2, WifiOff, X } from 'lucide-react';
import type { QueuedOfflineSale } from '../lib/offlineQueue';
import { formatNaira } from '../lib/whatsapp';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const UPDATE_POLL_INTERVAL_MS = 60_000;
const RELOAD_COOLDOWN_MS = 15_000;
const LAST_RELOAD_AT_KEY = 'smstocks_last_update_reload_at';
const LAST_BUILD_KEY = 'smstocks_last_update_build';

let swRegistration: ServiceWorkerRegistration | null = null;
let swUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const updateListeners = new Set<(targetBuild?: string) => void>();

function notifyUpdateAvailable(targetBuild?: string) {
  updateListeners.forEach((cb) => cb(targetBuild));
}

function getCurrentBuildId(): string {
  return typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';
}

function isAuthRedirectInProgress(): boolean {
  try {
    const search = window.location.search || '';
    const hash = window.location.hash || '';
    const combined = `${search}&${hash}`;
    return /(?:^|[?&#])(code|state|apiKey|access_token|id_token|oobCode)=/.test(combined);
  } catch {
    return false;
  }
}

function canAutoReload(targetBuild?: string): boolean {
  if (isAuthRedirectInProgress()) return false;
  try {
    const lastAt = Number(sessionStorage.getItem(LAST_RELOAD_AT_KEY) || '0');
    if (Date.now() - lastAt < RELOAD_COOLDOWN_MS) return false;
    if (targetBuild) {
      const lastBuild = sessionStorage.getItem(LAST_BUILD_KEY);
      if (lastBuild === targetBuild) return false;
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

function markAutoReload(targetBuild?: string) {
  try {
    sessionStorage.setItem(LAST_RELOAD_AT_KEY, String(Date.now()));
    if (targetBuild) {
      sessionStorage.setItem(LAST_BUILD_KEY, targetBuild);
    }
  } catch {
    // ignore storage errors
  }
}

export async function checkForAppUpdate(): Promise<'updated' | 'latest' | 'offline'> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'offline';
  }
  if (isAuthRedirectInProgress()) {
    return 'latest';
  }

  let found = false;
  let targetBuild: string | undefined;

  if (swRegistration) {
    try {
      await swRegistration.update();
      if (swRegistration.waiting) {
        found = true;
      }
    } catch {
      // ignore transient network failures
    }
  }

  const currentBuild = getCurrentBuildId();
  if (currentBuild !== 'dev') {
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' }
      });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const data = (await res.json()) as { buildId?: string };
        if (data.buildId && data.buildId !== currentBuild) {
          found = true;
          targetBuild = data.buildId;
        }
      }
    } catch {
      // ignore transient network failures
    }
  }

  if (found && canAutoReload(targetBuild)) {
    notifyUpdateAvailable(targetBuild);
    return 'updated';
  }
  return 'latest';
}

export async function applyAppUpdate(targetBuild?: string) {
  if (isAuthRedirectInProgress()) return;
  markAutoReload(targetBuild);
  try {
    if (swUpdateFn) {
      await swUpdateFn(true);
    }
  } catch {
    // fall through to hard reload
  }
  // Ensure fresh HTML/assets load cleanly when a newer build is detected
  const url = new URL(window.location.href);
  url.searchParams.set('_upd', String(Date.now()));
  window.location.replace(url.toString());
}

export function AutoUpdateManager() {
  const [updateReady, setUpdateReady] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const targetBuildRef = useRef<string | undefined>(undefined);
  const dismissedRef = useRef(false);
  const initializedRef = useRef(false);

  // Strip temporary ?_upd cache-busting parameter after reload so URLs stay clean
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_upd')) {
        url.searchParams.delete('_upd');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore URL errors
    }
  }, []);

  // Register SW and wire background polling + visibility/online triggers
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const triggerUpdate = (buildId?: string) => {
      if (isAuthRedirectInProgress()) return;
      if (dismissedRef.current && buildId === targetBuildRef.current) return;
      if (!canAutoReload(buildId)) return;
      dismissedRef.current = false;
      targetBuildRef.current = buildId;
      setCountdown(3);
      setUpdateReady(true);
    };

    updateListeners.add(triggerUpdate);

    try {
      const updateSW = registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          swRegistration = registration || null;
        },
        onNeedRefresh() {
          triggerUpdate();
        }
      });
      swUpdateFn = updateSW;
    } catch {
      // Service workers may be unavailable in restricted contexts
    }

    const hadController = Boolean(navigator.serviceWorker?.controller);
    const onControllerChange = () => {
      // Only auto-reload when replacing an existing SW, never on very first install
      if (!hadController) return;
      triggerUpdate();
    };
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    const runCheck = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void checkForAppUpdate();
      }
    };

    const initialTimer = window.setTimeout(runCheck, 4_000);
    const pollInterval = window.setInterval(runCheck, UPDATE_POLL_INTERVAL_MS);
    window.addEventListener('online', runCheck);
    window.addEventListener('focus', runCheck);
    document.addEventListener('visibilitychange', runCheck);

    return () => {
      updateListeners.delete(triggerUpdate);
      window.clearTimeout(initialTimer);
      window.clearInterval(pollInterval);
      window.removeEventListener('online', runCheck);
      window.removeEventListener('focus', runCheck);
      document.removeEventListener('visibilitychange', runCheck);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  // Countdown and auto-refresh seamlessly
  useEffect(() => {
    if (!updateReady) return;
    if (countdown <= 0) {
      void applyAppUpdate(targetBuildRef.current);
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1_000);
    return () => window.clearTimeout(timer);
  }, [updateReady, countdown]);

  if (!updateReady) return null;

  return (
    <div className="no-print fixed top-16 sm:top-20 left-3 right-3 sm:left-auto sm:right-4 z-[60] max-w-sm ml-auto">
      <div className="bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 p-3.5 flex items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center shrink-0">
          <RefreshCw className="w-4 h-4 animate-spin" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold leading-snug">New update ready</p>
          <p className="text-[11px] text-slate-300">Auto-refreshing to install in {countdown}s…</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void applyAppUpdate(targetBuildRef.current)}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-500"
          >
            Now
          </button>
          <button
            type="button"
            onClick={() => {
              dismissedRef.current = true;
              setUpdateReady(false);
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Delay update"
            title="Update later"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function CheckUpdatesButton() {
  const [status, setStatus] = useState<'idle' | 'checking' | 'latest' | 'updated' | 'offline'>('idle');

  const handleCheck = async () => {
    setStatus('checking');
    const result = await checkForAppUpdate();
    setStatus(result);
    if (result === 'latest' || result === 'offline') {
      window.setTimeout(() => setStatus('idle'), 3_500);
    }
  };

  return (
    <button
      type="button"
      disabled={status === 'checking' || status === 'updated'}
      onClick={handleCheck}
      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-60"
    >
      {status === 'latest' ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
      ) : (
        <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${status === 'checking' ? 'animate-spin' : ''}`} />
      )}
      {status === 'checking'
        ? 'Checking…'
        : status === 'latest'
        ? 'Up to date'
        : status === 'updated'
        ? 'Installing update…'
        : status === 'offline'
        ? 'Offline — connect first'
        : 'Check for Updates'}
    </button>
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: !!deferredPrompt, isInstalled, isIOS, install };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 transition-colors ${
          compact ? 'px-3 py-1.5 text-[11px]' : 'w-full px-4 py-2.5 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100 transition-colors ${
            compact ? 'px-3 py-1.5 text-[11px]' : 'w-full px-4 py-2.5 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          Install on iPhone
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl shadow-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Install SM-STOCKS on iPhone</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside">
                <li>Tap the <strong>Share</strong> icon in your Safari toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> — SM-STOCKS opens like a native app even offline.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed top-15 left-3 right-3 lg:top-auto lg:bottom-4 lg:right-auto lg:left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600/95 backdrop-blur-xs px-3.5 py-2 text-xs font-semibold text-white shadow-md">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — sales queue locally &amp; auto-sync when back online</span>
    </div>
  );
}

export function SyncQueueBadge({
  queuedSales,
  syncing,
  onSyncNow,
  onDiscardQueued,
  compact = false
}: {
  queuedSales: QueuedOfflineSale[];
  syncing: boolean;
  onSyncNow: () => Promise<void>;
  onDiscardQueued?: (localId: string) => void;
  compact?: boolean;
}) {
  const isOnline = useOnlineStatus();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (evt: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const count = queuedSales.length;

  let badgeStyle = 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100';
  let label = isOnline ? 'Synced' : 'Offline';
  let Icon = isOnline ? Cloud : CloudOff;

  if (syncing) {
    badgeStyle = 'bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100';
    label = count > 0 ? `Syncing ${count}…` : 'Syncing…';
    Icon = RefreshCw;
  } else if (count > 0) {
    badgeStyle = 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100';
    label = isOnline ? `${count} pending sync` : `Offline • ${count} queued`;
    Icon = isOnline ? RefreshCw : CloudOff;
  } else if (!isOnline) {
    badgeStyle = 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100';
  }

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-lg border font-bold whitespace-nowrap transition-colors ${badgeStyle} ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-xs'
        }`}
        title="View offline sale queue & cloud sync status"
      >
        <Icon className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
        <span className="tabular-nums">{label}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
            <div>
              <p className="text-xs font-bold text-slate-900">
                {count > 0 ? `Offline Sale Queue (${count})` : 'Cloud Sync Status'}
              </p>
              <p className="text-[11px] text-slate-500">
                {isOnline
                  ? count > 0
                    ? 'Ready to push queued sales to Google Cloud'
                    : 'All POS receipts are backed up online'
                  : 'Waiting for internet connection to sync'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:bg-slate-200/70"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {count === 0 ? (
            <div className="p-4 text-center space-y-1.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-800">No queued offline sales</p>
              <p className="text-[11px] text-slate-500">
                If network drops at the counter, completed sales save here safely until reconnected.
              </p>
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {queuedSales.map((q) => (
                <div key={q.localId} className="p-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        {q.optimisticSale.receiptNumber}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500">
                        {q.paymentMethod}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 truncate">
                      {q.customerName} • {q.optimisticItems.length} item{q.optimisticItems.length === 1 ? '' : 's'}
                    </p>
                    {q.lastError && (
                      <p className="text-[10px] text-red-600 mt-0.5 line-clamp-2">{q.lastError}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                      {formatNaira(q.optimisticSale.totalAmount)}
                    </span>
                    {onDiscardQueued && (
                      <button
                        type="button"
                        onClick={() => onDiscardQueued(q.localId)}
                        className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"
                        title="Discard queued entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {count > 0 && (
            <div className="p-3 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                disabled={syncing || !isOnline}
                onClick={() => void onSyncNow()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing…' : isOnline ? 'Sync Now' : 'Waiting for Internet…'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
