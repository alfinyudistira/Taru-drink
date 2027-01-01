import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { animate, motionValue, type MotionValue } from 'framer-motion';

/* ============================================================
   Types
   ============================================================ */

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

/* ============================================================
   Constants
   ============================================================ */

const SPRING_IN = {
  stiffness: 190,
  damping: 26,
  restDelta: 0.002,
  restSpeed: 0.02,
} as const;

const SPRING_OUT = { stiffness: 240, damping: 28 } as const;

const DEFAULT_MAX_LAYERS = 4;
const DEFAULT_KEEP_LAYERS = 3;
const DEFAULT_SAFETY_TIMEOUT_MS = 3_000;

const mod = (n: number, m: number) => ((n % m) + m) % m;

/* ============================================================
   Public options & result
   ============================================================ */

/** Reason a layer transition completed. */
export type TransitionEndReason =
  | 'settle' // committed to new variant
  | 'cancel' // reverted to previous
  | 'jump' // hard reset (jump() called)
  | 'replace' // evicted by MAX_LAYERS or safety timeout
  | 'replace-timeout'; // safety timeout fired

export interface CurtainOptions {
  /** Max layers in stack before eviction. Default 4. */
  maxLayers?: number;
  /** Layers to keep when MAX_LAYERS exceeded. Default 3. */
  keepLayers?: number;
  /**
   * Safety timeout (ms) — force-complete animation if stuck.
   * Set to 0 to disable. Default 3000.
   */
  safetyTimeoutMs?: number;
  /** Fired when new layer is pushed (drag started). */
  onTransitionStart?: (
    layer: Layer,
    fromIndex: number,
    toIndex: number,
  ) => void;
  /** Fired when layer transition completes (any reason). */
  onTransitionEnd?: (layer: Layer, reason: TransitionEndReason) => void;
}

export interface CurtainDebugInfo {
  layers: Array<{ id: number; i: number; dir: number; p: number }>;
  runningAnims: number[];
  uid: number;
  transitionCount: number;
}

export interface UseCurtainResult {
  /* State */
  layers: Layer[];

  /* Actions (stable identity — safe for useEffect deps) */
  push: (dir: 1 | -1, i?: number) => Layer;
  settle: (l: Layer, velocity?: number) => void;
  cancel: (l: Layer) => void;
  go: (dir: 1 | -1, velocity?: number) => void;
  jump: (i: number) => void;

  /* Derived (reactive — recompute on state change) */
  top: Layer | undefined;
  topIndex: number;
  isTransitioning: boolean;
  canGo: boolean;
  nextIndex: number;
  prevIndex: number;
  transitionCount: number;

  /* Utilities */
  /** Predict index `dir` away from current top. Reads latest ref. */
  peek: (dir: 1 | -1) => number;
  /** Dev diagnostic snapshot. */
  debug: () => CurtainDebugInfo;
}

/* ============================================================
   Hook
   ============================================================ */

/**
 * Stack layer untuk animasi "curtain" antar varian.
 * - Setiap transisi = layer baru di atas (klik cepat tidak memotong animasi lama)
 * - Animasi dilacak per layer ID (tidak bentrok saat settle/cancel berturut-turut)
 * - Layer yang terpotong MAX_LAYERS langsung dihentikan animasinya
 * - Aman untuk unmount, React StrictMode, dan `noUncheckedIndexedAccess`
 * - `reduce` → lompat instan tanpa spring (untuk prefers-reduced-motion)
 * - Masterpiece: safety timeout, callbacks, peek, debug, velocity preserve
 */
export function useCurtain(
  total = 3,
  reduce = false,
  initialIndex = 0,
  options?: CurtainOptions,
): UseCurtainResult {
  const count = Math.max(1, Math.floor(total));
  const uid = useRef(1);
  const mounted = useRef(true);
  const anims = useRef<Map<number, RunningAnim>>(new Map());

  /* Options read from ref — callbacks can change without breaking memo */
  const optionsRef = useRef(options);
  optionsRef.current = options;

  /* Effective limits — read fresh each render */
  const maxLayers = options?.maxLayers ?? DEFAULT_MAX_LAYERS;
  const keepLayers = Math.min(
    options?.keepLayers ?? DEFAULT_KEEP_LAYERS,
    maxLayers - 1,
  ); // never keep >= max

  const [layers, setLayers] = useState<Layer[]>(() => [
    { id: 0, i: mod(initialIndex, count), dir: 0, p: motionValue(1) },
  ]);
  const ref = useRef<Layer[]>(layers);

  /** Metric: total transitions pushed (drag starts). */
  const [transitionCount, setTransitionCount] = useState(0);

  /* ---------------- Animation primitives ---------------- */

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

  /* ---------------- Mount lifecycle ---------------- */

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopAll();
    };
  }, [stopAll]);

  /* ---------------- Safe state setter ---------------- */

  const set = useCallback((next: Layer[]) => {
    if (!mounted.current) return;
    ref.current = next;
    setLayers(next);
  }, []);

  /* ---------------- Notify helper (safe) ---------------- */

  const notifyStart = useCallback(
    (layer: Layer, fromIndex: number, toIndex: number) => {
      try {
        optionsRef.current?.onTransitionStart?.(layer, fromIndex, toIndex);
      } catch {
        /* listener error — ignore */
      }
    },
    [],
  );

  const notifyEnd = useCallback(
    (layer: Layer, reason: TransitionEndReason) => {
      try {
        optionsRef.current?.onTransitionEnd?.(layer, reason);
      } catch {
        /* listener error — ignore */
      }
    },
    [],
  );

  /* ---------------- Push ---------------- */

  const push = useCallback(
    (dir: 1 | -1, i?: number) => {
      const top = ref.current[ref.current.length - 1];
      const currentIndex = top?.i ?? 0;
      const nextIndex =
        i !== undefined ? mod(i, count) : mod(currentIndex + dir, count);
      const l: Layer = {
        id: uid.current++,
        i: nextIndex,
        dir,
        p: motionValue(0),
      };

      // Notify parent — drag started
      notifyStart(l, currentIndex, nextIndex);
      setTransitionCount((c) => c + 1);

      /* Evict old layers if stack exceeded */
      const cut =
        ref.current.length >= maxLayers
          ? ref.current.length - keepLayers
          : 0;
      let base = ref.current;

      if (cut > 0) {
        const evicted = ref.current.slice(0, cut);
        evicted.forEach((old) => {
          stopAnim(old.id);
          notifyEnd(old, 'replace');
        });
        base = ref.current.slice(cut);

        // Ensure bottom layer is fully opaque — no gap during rapid swipes
        const bottom = base[0];
        if (bottom && bottom.p.get() < 1) {
          stopAnim(bottom.id);
          bottom.p.set(1);
          notifyEnd(bottom, 'replace');
        }
      }

      set([...base, l]);
      return l;
    },
    [count, maxLayers, keepLayers, set, stopAnim, notifyStart, notifyEnd],
  );

  /* ---------------- Settle ---------------- */

  const settle = useCallback(
    (l: Layer, velocity = 0) => {
      if (!mounted.current) return;
      const kNow = ref.current.indexOf(l);

      /* Layer already removed — ignore, but stop its anim */
      if (kNow < 0) {
        stopAnim(l.id);
        return;
      }

      /* Layer at bottom — finalize instantly */
      if (kNow === 0) {
        stopAnim(l.id);
        l.p.set(1);
        notifyEnd(l, 'settle');
        return;
      }

      stopAnim(l.id);

      /* Reduced motion — jump to completion */
      if (reduce) {
        l.p.set(1);
        set(ref.current.slice(kNow));
        notifyEnd(l, 'settle');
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

      const safetyMs =
        optionsRef.current?.safetyTimeoutMs ?? DEFAULT_SAFETY_TIMEOUT_MS;
      let safetyTimer: number | undefined;

      const complete = (reason: TransitionEndReason) => {
        if (finished) return;
        finished = true;
        if (safetyTimer !== undefined) window.clearTimeout(safetyTimer);
        if (anims.current.get(l.id) === entry) anims.current.delete(l.id);
        notifyEnd(l, reason);
      };

      entry.ctrl = animate(l.p, 1, {
        type: 'spring',
        ...SPRING_IN,
        velocity: safeVelocity,
        onComplete: () => {
          complete('settle');
          if (cancelled) return;
          if (!mounted.current) return;
          const k = ref.current.indexOf(l);
          if (k > 0) set(ref.current.slice(k));
        },
      });

      if (!finished && !cancelled) {
        anims.current.set(l.id, entry);

        /* Safety timeout — force complete if spring hangs */
        if (safetyMs > 0) {
          safetyTimer = window.setTimeout(() => {
            if (finished || cancelled || !mounted.current) return;
            entry.cancel();
            l.p.set(1);
            complete('replace-timeout');
            const k = ref.current.indexOf(l);
            if (k > 0) set(ref.current.slice(k));
          }, safetyMs);
        }
      }
    },
    [reduce, set, stopAnim, notifyEnd],
  );

  /* ---------------- Cancel ---------------- */

  const cancel = useCallback(
    (l: Layer) => {
      if (!mounted.current) return;
      stopAnim(l.id);
      const kNow = ref.current.indexOf(l);
      if (kNow <= 0) return;

      if (reduce) {
        set(ref.current.filter((x) => x !== l));
        notifyEnd(l, 'cancel');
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

      const safetyMs =
        optionsRef.current?.safetyTimeoutMs ?? DEFAULT_SAFETY_TIMEOUT_MS;
      let safetyTimer: number | undefined;

      const complete = (reason: TransitionEndReason) => {
        if (finished) return;
        finished = true;
        if (safetyTimer !== undefined) window.clearTimeout(safetyTimer);
        if (anims.current.get(l.id) === entry) anims.current.delete(l.id);
        notifyEnd(l, reason);
      };

      entry.ctrl = animate(l.p, 0, {
        type: 'spring',
        ...SPRING_OUT,
        onComplete: () => {
          complete('cancel');
          if (cancelled) return;
          if (!mounted.current) return;
          const k = ref.current.indexOf(l);
          if (k > 0) set(ref.current.filter((x) => x !== l));
        },
      });

      if (!finished && !cancelled) {
        anims.current.set(l.id, entry);

        if (safetyMs > 0) {
          safetyTimer = window.setTimeout(() => {
            if (finished || cancelled || !mounted.current) return;
            entry.cancel();
            l.p.set(0);
            complete('replace-timeout');
            const k = ref.current.indexOf(l);
            if (k > 0) set(ref.current.filter((x) => x !== l));
          }, safetyMs);
        }
      }
    },
    [reduce, set, stopAnim, notifyEnd],
  );

  /* ---------------- Go (with velocity) ---------------- */

  const go = useCallback(
    (dir: 1 | -1, velocity = 0) => {
      if (count <= 1) return;
      settle(push(dir), velocity);
    },
    [count, push, settle],
  );

  /* ---------------- Jump (hard reset) ---------------- */

  const jump = useCallback(
    (i: number) => {
      if (!mounted.current) return;

      /* Notify running layers — they're being force-removed */
      const snapshot = [...ref.current];
      snapshot.forEach((l) => {
        if (l.p.get() < 1) {
          notifyEnd(l, 'jump');
        }
      });

      stopAll();
      set([
        {
          id: uid.current++,
          i: mod(i, count),
          dir: 0,
          p: motionValue(1),
        },
      ]);
    },
    [count, set, stopAll, notifyEnd],
  );

  /* ---------------- Derived state ---------------- */

  const top = layers[layers.length - 1];
  const topIndex = top?.i ?? 0;
  const isTransitioning = layers.length > 1;
  const canGo = count > 1;
  const nextIndex = mod(topIndex + 1, count);
  const prevIndex = mod(topIndex - 1, count);

  /* ---------------- Peek (reads latest ref, not closure) ---------------- */

  const peek = useCallback(
    (dir: 1 | -1) => {
      const currTop = ref.current[ref.current.length - 1];
      return mod((currTop?.i ?? 0) + dir, count);
    },
    [count],
  );

  /* ---------------- Debug ---------------- */

  const debug = useCallback(
    (): CurtainDebugInfo => ({
      layers: ref.current.map((l) => ({
        id: l.id,
        i: l.i,
        dir: l.dir,
        p: l.p.get(),
      })),
      runningAnims: Array.from(anims.current.keys()),
      uid: uid.current,
      transitionCount,
    }),
    [transitionCount],
  );

  /* ---------------- Return ---------------- */

  return useMemo(
    () => ({
      layers,
      push,
      settle,
      cancel,
      go,
      jump,
      top,
      topIndex,
      isTransitioning,
      canGo,
      nextIndex,
      prevIndex,
      transitionCount,
      peek,
      debug,
    }),
    [
      layers,
      push,
      settle,
      cancel,
      go,
      jump,
      top,
      topIndex,
      isTransitioning,
      canGo,
      nextIndex,
      prevIndex,
      transitionCount,
      peek,
      debug,
    ],
  );
}
