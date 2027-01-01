import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './ErrorBoundary';
import './index.css';

/* ============================================================
   Constants
   ============================================================ */
const MOUNT_MARK = 'taru:mounted';
const LOAD_MARK = 'taru:script-loaded';

/* ============================================================
   1. Console branding — deferred (setelah mount berhasil)
   Jangan dijalankan sebelum React ready — kalau ada error
   initialization, message ini menghilang sia-sia.
   ============================================================ */
function printBranding() {
  try {
    console.log(
      '%cTARU%c  Botanical Craft Aperitif · Concept, design & engineering — Alfin Yudistira (@alvyxr)',
      'font:700 22px Georgia;color:#FFD9A8;background:#5A2E17;padding:2px 8px;border-radius:4px',
      'color:inherit;font:500 12px ui-monospace,monospace',
    );
  } catch {
    /* console diblokir — abaikan */
  }
}

/* ============================================================
   2. Masterpiece: performance mark (deferred branding gate)
   ============================================================ */
function mark(name: string): void {
  try {
    performance.mark(name);
  } catch {
    /* perf API tidak tersedia */
  }
}

mark(LOAD_MARK);

/* ============================================================
   3. Masterpiece: global error handlers
   Menangkap async errors (setTimeout, event handler) yang
   tidak tertangkap oleh ErrorBoundary.
   ============================================================ */
function installGlobalHandlers(): void {
  // Unhandled promise rejection
  window.addEventListener('unhandledrejection', (event) => {
    // eslint-disable-next-line no-console
    console.error('[TARU] Unhandled rejection:', event.reason);
    // Optional: kirim ke Sentry
    // Sentry.captureException(event.reason);
  });

  // Window error event (script load failure, dll)
  window.addEventListener('error', (event) => {
    // Ignore resource load errors (img, script) — they have no `error` object
    if (!event.error) return;
    // eslint-disable-next-line no-console
    console.error('[TARU] Global error:', event.error);
  });
}

/* ============================================================
   4. Masterpiece: beforeunload warning
   Peringatkan user kalau ada data yang belum di-checkout.
   ============================================================ */
function installUnloadGuard(): void {
  window.addEventListener('beforeunload', (e) => {
    // Cek apakah cart masih ada isinya (via localStorage)
    try {
      const raw = localStorage.getItem('taru-cart');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const items: unknown[] = Array.isArray(parsed?.items) ? parsed.items : [];
      if (items.length === 0) return;
      // Browser modern ignore message — hanya trigger native prompt
      e.preventDefault();
      e.returnValue = '';
    } catch {
      /* noop */
    }
  });
}

/* ============================================================
   5. Masterpiece: Web Vitals inline reporter
   Kirim LCP / CLS / INP ke console (dev) atau endpoint (prod).
   ============================================================ */
function reportWebVitals(): void {
  if (typeof PerformanceObserver === 'undefined') return;

  const log = (name: string, value: number): void => {
    // eslint-disable-next-line no-console
    console.info(`[TARU] ${name}: ${value.toFixed(1)}`);
  };

  try {
    // LCP (Largest Contentful Paint)
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) log('LCP', last.startTime);
    }).observe({ type: 'largest-contentful-paint', buffered: true });

    // CLS (Cumulative Layout Shift)
    let cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const e = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
        if (!e.hadRecentInput && typeof e.value === 'number') {
          cls += e.value;
        }
      }
      log('CLS', cls * 1000);
    }).observe({ type: 'layout-shift', buffered: true });

    // INP (Interaction to Next Paint) — rough measurement
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const e = entry as PerformanceEntry & { processingStart?: number };
        const dur = e.duration;
        if (dur > 200) log('INP-slow', dur);
      }
    }).observe({ type: 'first-input', buffered: true });
  } catch {
    /* PerformanceObserver tidak mendukung entry type tertentu */
  }
}

/* ============================================================
   6. Masterpiece: mount timing
   ============================================================ */
function measureMount(): void {
  try {
    mark(MOUNT_MARK);
    performance.measure('taru:boot', LOAD_MARK, MOUNT_MARK);
    const measure = performance.getEntriesByName('taru:boot')[0];
    if (measure && import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.info(
        `[TARU] Boot time: ${measure.duration.toFixed(0)}ms (dev only)`,
      );
    }
  } catch {
    /* perf API tidak tersedia */
  }
}

/* ============================================================
   7. Root render
   ============================================================ */
const root = document.getElementById('root');
if (!root) {
  // Fatal — tidak bisa mount React. Print jelas + throw.
  // eslint-disable-next-line no-console
  console.error(
    '[TARU] Root element #root tidak ditemukan. Pastikan <div id="root"> ada di HTML.',
  );
  throw new Error('Root element #root tidak ditemukan');
}

// Install handlers sebelum render (agar error di App tertangkap)
installGlobalHandlers();
installUnloadGuard();

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary
      onError={(error, info) => {
        // Production hook — Sentry / Logtail / dsb
        // Sentry.captureException(error, { extra: { componentStack: info.componentStack } });
        if (import.meta.env.DEV) {
          // eslint-disable-next-line no-console
          console.error('[TARU] ErrorBoundary caught:', error, info);
        }
      }}
    >
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// Deferred: jalan setelah React commit
requestAnimationFrame(() => {
  printBranding();
  measureMount();
  if (import.meta.env.DEV) reportWebVitals();
});

/* ============================================================
   8. Dev-only: keyboard shortcut hints
   ============================================================ */
if (import.meta.env.DEV) {
  try {
    console.info(
      '[TARU dev] Shortcuts: ←/→ pindah varian · 1–3 direct · Ctrl+Z undo · / search · ? about',
    );
  } catch {
    /* noop */
  }
}
