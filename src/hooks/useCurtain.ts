import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { animate, motionValue, type MotionValue } from 'framer-motion';

export interface Layer {
  id: number;
  i: number;
  dir: -1 | 0 | 1;
  p: MotionValue<number>;
}

export interface Geo {
  w: number;
  left: number;
  right: number;
}

type AnimCtrl = ReturnType<typeof animate>;

interface RunningAnim {
  ctrl?: AnimCtrl;
  cancel: () => void;
}

const SPRING_IN = {
  stiffness: 190,
  damping: 26,
  restDelta: 0.002,
  restSpeed: 0.02,
} as const;

const SPRING_OUT = { stiffness: 240, damping: 28 } as const;

const MAX_LAYERS = 4;
const KEEP_LAYERS = 3;

const mod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * Stack layer untuk animasi "curtain" antar varian.
 * - Setiap transisi = layer baru di atas (klik cepat tidak memotong animasi lama)
 * - Animasi dilacak per layer ID (tidak bentrok saat settle/cancel berturut-turut)
 * - Layer yang terpotong MAX_LAYERS langsung dihentikan animasinya
 * - Aman untuk unmount, React StrictMode, dan `noUncheckedIndexedAccess`
 * - `reduce` → lompat instan tanpa spring (untuk prefers-reduced-motion)
 */
export function useCurtain(total = 3, reduce = false, initialIndex = 0) {
  const count = Math.max(1, Math.floor(total));
  const uid = useRef(1);
  const mounted = useRef(true);
  const anims = useRef<Map<number, RunningAnim>>(new Map());

  const [layers, setLayers] = useState<Layer[]>(() => [
    { id: 0, i: mod(initialIndex, count), dir: 0, p: motionValue(1) },
  ]);
  const ref = useRef<Layer[]>(layers);

  const stopAnim = useCallback((id: number) => {
    const running = anims.current.get(id);
    if (!running) return;
    anims.current.delete(id);
    running.cancel();
  }, []);

  const stopAll = useCallback(() => {
    anims.current.forEach((running) => running.cancel());
    anims.current.clear();
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopAll();
    };
  }, [stopAll]);

  const set = useCallback((next: Layer[]) => {
    if (!mounted.current) return;
    ref.current = next;
    setLayers(next);
  }, []);

  const push = useCallback(
    (dir: 1 | -1, i?: number) => {
      const top = ref.current[ref.current.length - 1];
      const currentIndex = top?.i ?? 0;
      const nextIndex = i !== undefined ? mod(i, count) : mod(currentIndex + dir, count);
      const l: Layer = { id: uid.current++, i: nextIndex, dir, p: motionValue(0) };

      const cut = ref.current.length >= MAX_LAYERS ? ref.current.length - KEEP_LAYERS : 0;
      let base = ref.current;
      if (cut > 0) {
        const evicted = ref.current.slice(0, cut);
        evicted.forEach((old) => stopAnim(old.id));
        base = ref.current.slice(cut);
        // Pastikan layer terbawah baru penuh agar tidak ada celah kosong saat spam klik
        const bottom = base[0];
        if (bottom && bottom.p.get() < 1) {
          stopAnim(bottom.id);
          bottom.p.set(1);
        }
      }

      set([...base, l]);
      return l;
    },
    [count, set, stopAnim],
  );

  const settle = useCallback(
    (l: Layer, velocity = 0) => {
      if (!mounted.current) return;
      const kNow = ref.current.indexOf(l);
      if (kNow < 0) {
        stopAnim(l.id);
        return;
      }
      if (kNow === 0) {
        stopAnim(l.id);
        l.p.set(1);
        return;
      }

      stopAnim(l.id);

      if (reduce) {
        l.p.set(1);
        set(ref.current.slice(kNow));
        return;
      }

      const safeVelocity = Number.isFinite(velocity) ? velocity : 0;
      let finished = false;
      let cancelled = false;
      const entry: RunningAnim = {
        cancel: () => {
          cancelled = true;
          entry.ctrl?.stop();
        },
      };

      entry.ctrl = animate(l.p, 1, {
        type: 'spring',
        ...SPRING_IN,
        velocity: safeVelocity,
        onComplete: () => {
          finished = true;
          if (cancelled) return;
          if (anims.current.get(l.id) === entry) anims.current.delete(l.id);
          if (!mounted.current) return;
          const k = ref.current.indexOf(l);
          if (k > 0) set(ref.current.slice(k));
        },
      });

      if (!finished && !cancelled) anims.current.set(l.id, entry);
    },
    [reduce, set, stopAnim],
  );

  const cancel = useCallback(
    (l: Layer) => {
      if (!mounted.current) return;
      stopAnim(l.id);
      const kNow = ref.current.indexOf(l);
      if (kNow <= 0) return;

      if (reduce) {
        set(ref.current.filter((x) => x !== l));
        return;
      }

      let finished = false;
      let cancelled = false;
      const entry: RunningAnim = {
        cancel: () => {
          cancelled = true;
          entry.ctrl?.stop();
        },
      };

      entry.ctrl = animate(l.p, 0, {
        type: 'spring',
        ...SPRING_OUT,
        onComplete: () => {
          finished = true;
          if (cancelled) return;
          if (anims.current.get(l.id) === entry) anims.current.delete(l.id);
          if (!mounted.current) return;
          const k = ref.current.indexOf(l);
          if (k > 0) set(ref.current.filter((x) => x !== l));
        },
      });

      if (!finished && !cancelled) anims.current.set(l.id, entry);
    },
    [reduce, set, stopAnim],
  );

  const go = useCallback(
    (dir: 1 | -1) => {
      if (count <= 1) return;
      settle(push(dir));
    },
    [count, push, settle],
  );

  const jump = useCallback(
    (i: number) => {
      if (!mounted.current) return;
      stopAll();
      set([{ id: uid.current++, i: mod(i, count), dir: 0, p: motionValue(1) }]);
    },
    [count, set, stopAll],
  );

  return useMemo(
    () => ({ layers, push, settle, cancel, go, jump }),
    [layers, push, settle, cancel, go, jump],
  );
}
