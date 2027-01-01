import {
  Component,
  type ErrorInfo,
  type ReactNode,
} from 'react';

/* ============================================================
   Constants
   ============================================================ */
const ERROR_HISTORY_KEY = 'taru-error-history';
const ERROR_HISTORY_TTL_MS = 60_000;
const RELOAD_LOOP_THRESHOLD = 2;

/* ============================================================
   Helpers
   ============================================================ */

/** Short stable ID untuk korelasi dengan support / logs. */
function makeErrorId(): string {
  const now = Date.now().toString(36).toUpperCase();
  const rand = Math.floor(Math.random() * 46656)
    .toString(36)
    .toUpperCase()
    .padStart(3, '0');
  return `ERR-${now}-${rand}`;
}

interface ErrorRecord {
  id: string;
  message: string;
  timestamp: number;
  count: number;
}

/**
 * Lacak error beruntun dalam window TTL.
 * Mendeteksi reload loop: kalau error > RELOAD_LOOP_THRESHOLD, disable reload.
 */
function trackErrorRecord(record: Omit<ErrorRecord, 'count'>): ErrorRecord {
  try {
    const raw = sessionStorage.getItem(ERROR_HISTORY_KEY);
    const prev: ErrorRecord | null = raw ? JSON.parse(raw) : null;

    const now = record.timestamp;
    if (prev && now - prev.timestamp < ERROR_HISTORY_TTL_MS) {
      const count = prev.count + 1;
      const next: ErrorRecord = { ...record, count };
      sessionStorage.setItem(ERROR_HISTORY_KEY, JSON.stringify(next));
      return next;
    }

    const fresh: ErrorRecord = { ...record, count: 1 };
    sessionStorage.setItem(ERROR_HISTORY_KEY, JSON.stringify(fresh));
    return fresh;
  } catch {
    // sessionStorage diblokir — return fresh record
    return { ...record, count: 1 };
  }
}

function clearErrorRecord(): void {
  try {
    sessionStorage.removeItem(ERROR_HISTORY_KEY);
  } catch {
    /* noop */
  }
}

/** Error name & stack dirangkum untuk copy-paste. */
function formatErrorForCopy(
  error: Error | undefined,
  info: ErrorInfo | undefined,
  id: string,
): string {
  const parts: string[] = [
    `Error ID: ${id}`,
    `Time: ${new Date().toISOString()}`,
    `URL: ${window.location.href}`,
    `UA: ${navigator.userAgent}`,
  ];
  if (error) {
    parts.push(`Message: ${error.message}`);
    parts.push(`Name: ${error.name}`);
    if (error.stack) parts.push(`Stack:\n${error.stack}`);
  }
  if (info?.componentStack) {
    parts.push(`Component Stack:${info.componentStack}`);
  }
  return parts.join('\n');
}

/* ============================================================
   Props & State
   ============================================================ */
interface Props {
  children: ReactNode;
  /** Optional callback — panggil saat error tertangkap (untuk Sentry, dll.). */
  onError?: (error: Error, info: ErrorInfo) => void;
  /** Optional — reset internal state bila key ini berubah. */
  resetKey?: string | number;
}

interface State {
  hasError: boolean;
  error?: Error;
  info?: ErrorInfo;
  errorId?: string;
  count: number;
  copied: boolean;
  offline: boolean;
}

/* ============================================================
   Component
   ============================================================ */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = {
    hasError: false,
    count: 0,
    copied: false,
    offline: false,
  };

  private retryButtonRef = { current: null as HTMLButtonElement | null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // Generate ID & track
    const record = trackErrorRecord({
      id: makeErrorId(),
      message: error.message,
      timestamp: Date.now(),
    });

    const offline =
      typeof navigator !== 'undefined' && navigator.onLine === false;

    this.setState({
      info,
      errorId: record.id,
      count: record.count,
      offline,
    });

    // Callback parent
    try {
      this.props.onError?.(error, info);
    } catch {
      /* callback itself failed — don't loop */
    }

    // eslint-disable-next-line no-console
    console.error('[TARU] ErrorBoundary:', error, info);
  }

  override componentDidUpdate(prevProps: Props) {
    // Reset bila resetKey berubah — parent bisa force-clear
    if (
      this.state.hasError &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.handleRetry();
    }
  }

  override componentDidMount() {
    if (this.state.hasError) {
      this.focusPrimaryAction();
    }
  }

  override componentDidCatch_deprecated_placeholder?: never; // (not needed)

  private focusPrimaryAction = () => {
    // Focus retry button untuk keyboard user
    requestAnimationFrame(() => {
      this.retryButtonRef.current?.focus({ preventScroll: true });
    });
  };

  private handleRetry = () => {
    clearErrorRecord();
    this.setState({
      hasError: false,
      error: undefined,
      info: undefined,
      errorId: undefined,
      count: 0,
      copied: false,
      offline: false,
    });
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleCopy = async () => {
    const { error, info, errorId } = this.state;
    const text = formatErrorForCopy(error, info, errorId ?? 'unknown');

    try {
      const clip = navigator.clipboard;
      if (!clip) throw new Error('no clipboard');
      await clip.writeText(text);
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 2000);
    } catch {
      // Fallback: focus + select pre block
      const pre = document.getElementById('taru-error-details');
      if (pre) {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
  };

  override render() {
    if (!this.state.hasError) return this.props.children;

    const { error, errorId, count, copied, offline } = this.state;
    const reloadLoop = count >= RELOAD_LOOP_THRESHOLD;

    return (
      <main
        role="alert"
        aria-live="assertive"
        aria-labelledby="taru-error-title"
        className="grid min-h-svh place-content-center justify-items-center gap-4 bg-bg p-6 text-center text-ink"
      >
        <h1
          id="taru-error-title"
          className="font-serif text-3xl text-balance"
        >
          {offline ? 'Sepertinya kamu offline' : 'Halaman mengalami gangguan'}
        </h1>
        <p className="max-w-sm text-sm opacity-80">
          {offline
            ? 'Periksa koneksi internetmu, lalu coba lagi.'
            : reloadLoop
              ? 'Error muncul berulang kali. Coba muat ulang — data tersimpan di browser.'
              : 'Ada error sementara saat memuat tampilan. Coba muat ulang halaman.'}
        </p>

        {/* Error ID untuk support correlation */}
        {errorId && (
          <p className="font-mono text-[11px] opacity-60">
            Kode error: <b>{errorId}</b>
            {count > 1 && ` · kejadian ke-${count}`}
          </p>
        )}

        {import.meta.env.DEV && error && (
          <pre
            id="taru-error-details"
            className="max-w-md overflow-x-auto rounded-xl bg-black/25 px-4 py-2 text-left font-mono text-xs text-accent"
          >
            {error.message}
            {error.stack && (
              <>
                {'\n\n'}
                {error.stack.split('\n').slice(1, 6).join('\n')}
              </>
            )}
          </pre>
        )}

        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            ref={(el) => {
              this.retryButtonRef.current = el;
            }}
            onClick={this.handleRetry}
            className="min-h-11 rounded-full border border-current px-6 text-sm font-semibold"
          >
            Coba lagi
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            disabled={reloadLoop && count > 2}
            className="min-h-11 rounded-full bg-accent px-6 text-sm font-bold text-accent-fg disabled:opacity-40"
          >
            {reloadLoop ? 'Muat ulang paksa' : 'Muat ulang'}
          </button>
          {import.meta.env.DEV && error && (
            <button
              type="button"
              onClick={this.handleCopy}
              className="min-h-11 rounded-full border border-current/40 px-6 text-sm font-medium"
            >
              {copied ? '✓ Tersalin' : 'Salin error'}
            </button>
          )}
        </div>

        {/* Helper text */}
        <p className="max-w-sm text-[11px] opacity-60">
          Data keranjang, favorit, dan poin tetap tersimpan di browser ini.
        </p>
      </main>
    );
  }
}
