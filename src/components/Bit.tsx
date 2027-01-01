import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import { BIT_FILES, REMOTE, asset } from '../data/assets';
import type { Variant } from '../data/variants';
import { renderBotanical } from './Botanicals';

/* ---------------- Constants ---------------- */

/** Timeout sebelum img dianggap gagal (img hang → fallback). Di-skip bila lazy={true}. */
const LOAD_TIMEOUT_MS = 12_000;

/** Backoff delays untuk retry. Total 3 attempts: initial + 2 retries. */
const RETRY_DELAYS_MS = [1_500, 4_000] as const;

/** TTL untuk entry di failure cache — auto-expire bila CDN pulih. */
const FAILED_TTL_MS = 5 * 60 * 1_000;

/* ---------------- Failure cache (module-level) ---------------- */

interface FailureEntry {
  at: number;
  attempts: number;
}

const failedUrls = new Map<string, FailureEntry>();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

function isFailed(src: string): boolean {
  const entry = failedUrls.get(src);
  if (!entry) return false;

  if (Date.now() - entry.at > FAILED_TTL_MS) {
    failedUrls.delete(src);
    return false;
  }
  return true;
}

function markFailed(src: string) {
  if (failedUrls.has(src)) return;
  failedUrls.set(src, { at: Date.now(), attempts: 1 });
  notify();
}

function markSuccess(src: string) {
  if (failedUrls.delete(src)) notify();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (failedUrls.size === 0) return;
    failedUrls.clear();
    notify();
  });
}

/* ---------------- Resolve src (safe modulo + local/CDN strategy) ---------------- */

function resolveBitSrc(id: Variant['id'], index: number): string | undefined {
  const list: readonly string[] | undefined = BIT_FILES[id];
  if (!list || list.length === 0) return undefined;

  const len = list.length;
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
  const name = list[((safe % len) + len) % len];
  if (!name) return undefined;

  const local = asset(name);
  if (local) return local;

  // Garnish depan (0–1) boleh fallback CDN; garnish blur belakang (2–3)
  // cukup SVG vektor → hemat request + stabil offline.
  return safe >= 0 && safe < 2 ? REMOTE[name] : undefined;
}

/* ---------------- Preload helper ---------------- */

const preloaded = new Set<string>();

function usePreload(src: string, priority: 'high' | 'low' | 'auto' | undefined) {
  useEffect(() => {
    if (priority !== 'high') return;
    if (typeof document === 'undefined') return;
    if (preloaded.has(src)) return;

    if (
      document.querySelector(
        `link[rel="preload"][as="image"][href="${CSS.escape(src)}"]`,
      )
    ) {
      preloaded.add(src);
      return;
    }

    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = src;
    document.head.appendChild(link);
    preloaded.add(src);

    return () => {
      link.remove();
      preloaded.delete(src);
    };
  }, [src, priority]);
}

/* ---------------- Photo ---------------- */

interface PhotoProps {
  src: string;
  fallback: ReactElement | null;
  lazy?: boolean;
  priority?: 'high' | 'low' | 'auto';
  onLoadSuccess?: () => void;
}

function Photo({
  src,
  fallback,
  lazy,
  priority,
  onLoadSuccess,
}: PhotoProps): ReactElement | null {
  const globalFailed = useSyncExternalStore(
    subscribe,
    () => isFailed(src),
    () => false,
  );

  const [localFailed, setLocalFailed] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setLocalFailed(false);
    setRetryAttempt(0);
  }, [src]);

  // Skip timeout untuk gambar lazy agar tidak salah ditandai gagal sebelum di-scroll
  useEffect(() => {
    if (lazy || globalFailed || localFailed) return;
    const t = window.setTimeout(() => {
      if (imgRef.current && !imgRef.current.complete) {
        setLocalFailed(true);
      }
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(t);
  }, [lazy, globalFailed, localFailed, src, retryAttempt]);

  useEffect(() => {
    if (!localFailed || globalFailed) return;

    if (retryAttempt >= RETRY_DELAYS_MS.length) {
      markFailed(src);
      return;
    }

    const delay = RETRY_DELAYS_MS[retryAttempt] ?? 4_000;
    const t = window.setTimeout(() => {
      setLocalFailed(false);
      setRetryAttempt((n) => n + 1);
    }, delay);
    return () => window.clearTimeout(t);
  }, [localFailed, retryAttempt, src, globalFailed]);

  usePreload(src, priority);

  const handleError = useCallback(() => setLocalFailed(true), []);

  const handleLoad = useCallback(() => {
    setLocalFailed(false);
    markSuccess(src);
    onLoadSuccess?.();
  }, [src, onLoadSuccess]);

  if (globalFailed || localFailed) return fallback;

  return (
    <img
      key={retryAttempt}
      ref={imgRef}
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      loading={lazy ? 'lazy' : undefined}
      fetchPriority={priority}
      onError={handleError}
      onLoad={handleLoad}
      className="h-full w-full object-contain"
    />
  );
}

/* ---------------- Bit ---------------- */

export interface BitProps {
  id: Variant['id'];
  index: number;
  lazy?: boolean;
  priority?: 'high' | 'low' | 'auto';
  onLoadSuccess?: () => void;
}

export const Bit = memo(function Bit({
  id,
  index,
  lazy,
  priority,
  onLoadSuccess,
}: BitProps): ReactElement | null {
  const src = resolveBitSrc(id, index);
  const fallback = renderBotanical(id, index);

  if (!src) return fallback;

  return (
    <Photo
      key={src}
      src={src}
      fallback={fallback}
      lazy={lazy}
      priority={priority}
      onLoadSuccess={onLoadSuccess}
    />
  );
});

/* ---------------- Backward compat ---------------- */

/**
 * @deprecated Prefer `<Bit id={...} index={...} />` untuk kontrol lazy/priority.
 */
export function bit(id: Variant['id'], i: number): ReactElement | null {
  return <Bit id={id} index={i} />;
}
