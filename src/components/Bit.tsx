import {
  memo,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import { BIT_FILES, REMOTE, asset } from '../data/assets';
import type { Variant } from '../data/variants';
import { renderBotanical } from './Botanicals';

/* ---------------- Failed URL cache (module-level, shared) ---------------- */

const failedUrls = new Set<string>();
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (failedUrls.size === 0) return;
    failedUrls.clear();
    listeners.forEach((fn) => fn());
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function markFailed(src: string) {
  failedUrls.add(src);
  listeners.forEach((fn) => fn());
}

/* ---------------- Resolve src (safe modulo + local/CDN strategy) ---------------- */

function resolveBitSrc(id: Variant['id'], index: number): string | undefined {
  const list = BIT_FILES[id];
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

/* ---------------- Photo ---------------- */

interface PhotoProps {
  src: string;
  fallback: ReactElement | null;
  lazy?: boolean;
  priority?: 'high' | 'low' | 'auto';
}

function Photo({ src, fallback, lazy, priority }: PhotoProps): ReactElement | null {
  // Subscribe ke failedUrls → otomatis retry saat 'online' mem-clear cache
  const bad = useSyncExternalStore(
    subscribe,
    () => failedUrls.has(src),
    () => false, // SSR fallback
  );

  if (bad) return fallback;

  return (
    <img
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      loading={lazy ? 'lazy' : undefined}
      fetchPriority={priority}
      onError={() => markFailed(src)}
      className="h-full w-full object-contain"
    />
  );
}

/* ---------------- Bit ---------------- */

export interface BitProps {
  id: Variant['id'];
  index: number;
  lazy?: boolean;
  /** Set 'high' untuk garnish LCP (index 0 di hero) → preload lebih cepat */
  priority?: 'high' | 'low' | 'auto';
}

/**
 * Foto botani bila tersedia; otomatis kembali ke ilustrasi SVG jika gagal dimuat.
 * - Memoized: skip re-render jika props sama
 * - Retry otomatis saat koneksi kembali online
 * - Lazy-load opsional untuk garnish non-hero
 */
export const Bit = memo(function Bit({
  id,
  index,
  lazy,
  priority,
}: BitProps): ReactElement | null {
  const src = resolveBitSrc(id, index);
  const fallback = renderBotanical(id, index);

  if (!src) return fallback;

  return <Photo key={src} src={src} fallback={fallback} lazy={lazy} priority={priority} />;
});

/* ---------------- Backward compat ---------------- */

/**
 * Helper kompatibel mundur untuk Scene.tsx dan Sections.tsx.
 * @deprecated Prefer `<Bit id={...} index={...} />` untuk kontrol lazy/priority.
 */
export function bit(id: Variant['id'], i: number): ReactElement | null {
  return <Bit id={id} index={i} />;
}
