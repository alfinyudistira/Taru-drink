import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type RefObject,
} from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'framer-motion';
import type { Geo, Layer } from '../hooks/useCurtain';
import { variants } from '../data/variants';
import { canSrc } from '../data/assets';

// ---------- Constants ----------
const FLIP_SPRING = {
  type: 'spring',
  stiffness: 155,
  damping: 20,
  mass: 0.95,
} as const;

const TILT_SPRING = {
  type: 'spring',
  stiffness: 160,
  damping: 14,
} as const;

const FACE_STYLE: CSSProperties = {
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
};

const PERSPECTIVE_STYLE: CSSProperties = { perspective: 1400 };

const INNER_3D_STYLE: CSSProperties = {
  transformStyle: 'preserve-3d',
  willChange: 'transform',
};

const SHEEN_BG_STYLE: CSSProperties = {
  backgroundSize: '240% 100%',
  backgroundRepeat: 'no-repeat',
};

const CAN_DEPTH = 26;        // setengah ketebalan visual silinder (px)
const SWIPE_THRESHOLD = 42;  // px untuk drag-to-flip (saat disableDrag={false})
const HAPTIC_MS = 8;
const BACK_PRELOAD_DELAY = 1200;

// ---------- Sub-component ----------
interface ShotProps {
  layer: Layer;
  geo: RefObject<Geo>;
  reduce: boolean;
  back: boolean;
  isTop: boolean;
}

/** Kaleng baru tersingkap tepat saat tepi tirai melintasinya. */
function Shot({ layer, geo, reduce, back, isTop }: ShotProps) {
  const v = variants[layer.i] ?? variants[0];
  const src = v ? canSrc(v.id, back) : undefined;

  const q = useTransform(layer.p, (p) => {
    const g = geo.current;
    if (!g || !layer.dir || p >= 1) return 1;
    const edge = layer.dir > 0 ? g.w * (1 - p) : g.w * p;
    const span = g.right - g.left || 1;
    return Math.min(1, Math.max(0, (layer.dir > 0 ? g.right - edge : edge - g.left) / span));
  });

  const clipPath = useTransform(q, (n) => {
    if (reduce || n >= 1) return 'none';
    const pct = (1 - n) * 100;
    return layer.dir > 0
      ? `inset(-5% -10% -5% ${pct}%)`
      : `inset(-5% ${pct}% -5% -10%)`;
  });

  const opacity = useTransform(layer.p, (p) => (reduce && layer.dir ? Math.min(1, p) : 1));

  if (!src) return null;

  return (
    <motion.div className="absolute inset-0" style={{ clipPath, opacity }}>
      <img
        src={src}
        alt=""
        draggable={false}
        decoding="async"
        fetchPriority={isTop && !back ? 'high' : back ? 'low' : 'auto'}
        className="can-img"
      />
    </motion.div>
  );
}

// ---------- Imperative API ----------
export interface CanHandle {
  /** Balik sisi kaleng. */
  flip: () => void;
  /** Set sisi secara eksplisit. */
  setSide: (side: 'front' | 'back') => void;
  /** Baca sisi sekarang. */
  getSide: () => 'front' | 'back';
}

export interface CanProps {
  layers: Layer[];
  geo: RefObject<Geo>;
  reduce: boolean;
  tilt: number;
  /** Ref untuk kontrol imperatif (opsional). */
  handleRef?: Ref<CanHandle>;
  /** Terpanggil setelah animasi flip selesai + sisi stabil. */
  onSideChange?: (side: 'front' | 'back') => void;
  /** Hook untuk sound effect — panggil saat flip trigger. */
  onFlipSound?: (side: 'front' | 'back') => void;
  /** Default true agar swipe horizontal tetap milik navigasi varian di stage. */
  disableDrag?: boolean;
}

export const Can = forwardRef<HTMLDivElement, CanProps>(
  (
    {
      layers,
      geo,
      reduce: reduceProp,
      tilt,
      handleRef,
      onSideChange,
      onFlipSound,
      disableDrag = true,
    },
    ref,
  ) => {
    const autoReduce = useReducedMotion() ?? false;
    const reduce = reduceProp || autoReduce;

    const [back, setBack] = useState(false);
    const [backReady, setBackReady] = useState(false);
    const [dragging, setDragging] = useState(false);

    const top = layers[layers.length - 1];
    const topId = top?.id;
    const activeVariant = (top ? variants[top.i] : undefined) ?? variants[0];
    const visibleLayers = layers.slice(-2);

    const setRefs = useCallback(
      (node: HTMLDivElement | null) => {
        if (typeof ref === 'function') ref(node);
        else if (ref) (ref as { current: HTMLDivElement | null }).current = node;
      },
      [ref],
    );

    // ---- Motion values ----
    const rotY = useMotionValue(0);
    const pointerX = useMotionValue(0.5);

    const liftScale = useTransform(rotY, [0, 90, 180], [1, 1.045, 1]);
    const shadowScaleX = useTransform(rotY, [0, 90, 180], [1, 0.72, 1]);
    const shadowOpacity = useTransform(rotY, [0, 90, 180], [0.58, 0.38, 0.58]);
    const sheenX = useTransform(rotY, [0, 180], ['0%', '100%']);
    const sheenOpacity = useTransform(rotY, [0, 45, 90, 135, 180], [0, 0.34, 0.14, 0.34, 0]);
    const pointerSheenX = useTransform(pointerX, [0, 1], ['100%', '0%']);
    const pointerSheenOpacity = useTransform(rotY, [0, 90, 180], [0.16, 0.04, 0.16]);

    // ---- Flip animation ----
    const lastSideRef = useRef<'front' | 'back'>('front');
    const onSideChangeRef = useRef(onSideChange);
    useEffect(() => {
      onSideChangeRef.current = onSideChange;
    }, [onSideChange]);

    useEffect(() => {
      const target = reduce ? 0 : back ? 180 : 0;
      const nextSide: 'front' | 'back' = back ? 'back' : 'front';

      const controls = animate(rotY, target, {
        ...(reduce ? { duration: 0 } : FLIP_SPRING),
        onComplete: () => {
          if (lastSideRef.current === nextSide) return;
          lastSideRef.current = nextSide;

          if (!reduce && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate(HAPTIC_MS);
            } catch {
              /* noop */
            }
          }
          onSideChangeRef.current?.(nextSide);
        },
      });
      return () => controls.stop();
    }, [back, reduce, rotY]);

    // ---- Preload sisi belakang setelah LCP aman ----
    useEffect(() => {
      if (backReady) return;
      const timer = window.setTimeout(() => setBackReady(true), BACK_PRELOAD_DELAY);
      return () => clearTimeout(timer);
    }, [backReady]);

    // ---- Reset ke depan saat varian berubah ----
    useEffect(() => {
      setBack(false);
    }, [topId]);

    // ---- Callbacks ----
    const warmBack = useCallback(() => setBackReady(true), []);

    const applyBack = useCallback(
      (next: boolean) => {
        setBackReady(true);
        setBack((prev) => {
          if (prev === next) return prev;
          onFlipSound?.(next ? 'back' : 'front');
          return next;
        });
      },
      [onFlipSound],
    );

    const toggleFlip = useCallback(() => {
      applyBack(!back);
    }, [applyBack, back]);

    const handleKeyDown = useCallback(
      (e: KeyboardEvent<HTMLDivElement>) => {
        switch (e.key) {
          case 'Enter':
          case ' ':
            e.preventDefault();
            toggleFlip();
            break;
          case 'ArrowRight':
            e.preventDefault();
            applyBack(true);
            break;
          case 'ArrowLeft':
            e.preventDefault();
            applyBack(false);
            break;
          case 'Escape':
            if (back) {
              e.preventDefault();
              applyBack(false);
            }
            break;
        }
      },
      [applyBack, back, toggleFlip],
    );

    // ---- Optional drag-to-flip + pointer-tracking sheen ----
    const dragStart = useRef<{ x: number; pointerId: number } | null>(null);
    const justDraggedRef = useRef(false);

    const handlePointerDown = useCallback(
      (e: ReactPointerEvent<HTMLDivElement>) => {
        if (reduce || disableDrag) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        dragStart.current = { x: e.clientX, pointerId: e.pointerId };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* noop */
        }
      },
      [reduce, disableDrag],
    );

    const handlePointerMove = useCallback(
      (e: ReactPointerEvent<HTMLDivElement>) => {
        if (!reduce) {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = (e.clientX - rect.left) / Math.max(1, rect.width);
          pointerX.set(Math.min(1, Math.max(0, x)));
        }

        if (!dragStart.current || dragStart.current.pointerId !== e.pointerId) return;
        const dx = e.clientX - dragStart.current.x;
        if (!dragging && Math.abs(dx) > 6) setDragging(true);
      },
      [pointerX, dragging, reduce],
    );

    const endDrag = useCallback(
      (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
        if (!dragStart.current || dragStart.current.pointerId !== e.pointerId) return;
        const dx = e.clientX - dragStart.current.x;
        dragStart.current = null;
        setDragging(false);
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          /* noop */
        }
        if (cancelled) return;
        if (Math.abs(dx) > SWIPE_THRESHOLD) {
          applyBack(dx < 0);
          justDraggedRef.current = true;
          window.setTimeout(() => {
            justDraggedRef.current = false;
          }, 100);
        }
      },
      [applyBack],
    );

    const handlePointerUp = useCallback(
      (e: ReactPointerEvent<HTMLDivElement>) => endDrag(e, false),
      [endDrag],
    );

    const handlePointerCancel = useCallback(
      (e: ReactPointerEvent<HTMLDivElement>) => endDrag(e, true),
      [endDrag],
    );

    const handlePointerLeave = useCallback(() => {
      pointerX.set(0.5);
    }, [pointerX]);

    const handleClick = useCallback(() => {
      if (justDraggedRef.current) return;
      toggleFlip();
    }, [toggleFlip]);

    // ---- Imperative API ----
    useImperativeHandle(
      handleRef,
      () => ({
        flip: toggleFlip,
        setSide: (side) => applyBack(side === 'back'),
        getSide: () => (back ? 'back' : 'front'),
      }),
      [toggleFlip, applyBack, back],
    );

    // ---- Render ----
    const variantName = activeVariant?.name ?? 'TARU';
    const sideTint = activeVariant?.bg ?? '#5a2e17';
    const sideLabel = back ? 'belakang' : 'depan';
    const actionHint = disableDrag ? 'Ketuk atau tekan Enter' : 'Ketuk, geser, atau tekan Enter';

    return (
      <motion.div
        ref={setRefs}
        data-bot
        data-dragging={dragging || undefined}
        tabIndex={0}
        role="button"
        aria-pressed={back}
        aria-label={`Kaleng TARU ${variantName}, sisi ${sideLabel}. ${actionHint} untuk membalik.`}
        className="can"
        style={PERSPECTIVE_STYLE}
        animate={{ rotate: reduce ? 0 : tilt * 5 }}
        transition={reduce ? { duration: 0 } : TILT_SPRING}
        onPointerEnter={warmBack}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onFocus={warmBack}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
      >
        <span className="hint" aria-hidden="true">
          {back ? 'ketuk untuk lihat depan' : 'ketuk untuk balik kaleng'}
        </span>

        {/* Shadow lantai tunggal — di luar Shot agar tidak dobel / hilang mendadak saat swipe */}
        <motion.div
          aria-hidden="true"
          className="can-shadow"
          style={
            reduce ? undefined : { scaleX: shadowScaleX, opacity: shadowOpacity }
          }
        />

        <motion.div
          className="relative h-full w-full"
          style={
            reduce
              ? undefined
              : { ...INNER_3D_STYLE, rotateY: rotY, scale: liftScale }
          }
        >
          {/* Sisi logam kiri & kanan + inti silinder 3D (posisi responsif di tepi kaleng) */}
          {false && !reduce && (
            <>
              <div
                aria-hidden="true"
                className="can-edge"
                style={{
                  left: `calc(13% - ${CAN_DEPTH}px)`,
                  right: 'auto',
                  width: CAN_DEPTH * 2,
                  transformOrigin: 'center',
                  transform: 'rotateY(-90deg)',
                  background: `linear-gradient(180deg, #b8b3ab 0%, ${sideTint} 8%, ${sideTint} 92%, #8e8982 100%)`,
                }}
              />
              <div
                aria-hidden="true"
                className="can-edge"
                style={{
                  left: 'auto',
                  right: `calc(13% - ${CAN_DEPTH}px)`,
                  width: CAN_DEPTH * 2,
                  transformOrigin: 'center',
                  transform: 'rotateY(90deg)',
                  background: `linear-gradient(180deg, #d7d2ca 0%, ${sideTint} 8%, ${sideTint} 92%, #a29d95 100%)`,
                }}
              />
              <div
                aria-hidden="true"
                className="can-core"
                style={{
                  background: `linear-gradient(90deg, color-mix(in srgb, ${sideTint} 72%, #000), color-mix(in srgb, ${sideTint} 86%, #fff), color-mix(in srgb, ${sideTint} 72%, #000))`,
                }}
              />
            </>
          )}

          {/* Sisi depan */}
          <div
            aria-hidden={back}
            className="absolute inset-0"
            style={{
              ...FACE_STYLE,
              transform: reduce ? 'none' : `translateZ(${CAN_DEPTH}px)`,
              opacity: reduce ? (back ? 0 : 1) : 1,
            }}
          >
            {visibleLayers.map((l) => (
              <Shot
                key={l.id}
                layer={l}
                geo={geo}
                reduce={reduce}
                back={false}
                isTop={l.id === topId}
              />
            ))}
            {!reduce && (
              <>
                <motion.div
                  aria-hidden="true"
                  className="can-sheen"
                  style={{
                    ...SHEEN_BG_STYLE,
                    opacity: sheenOpacity,
                    backgroundPositionX: sheenX,
                  }}
                />
                <motion.div
                  aria-hidden="true"
                  className="can-sheen"
                  style={{
                    ...SHEEN_BG_STYLE,
                    opacity: pointerSheenOpacity,
                    backgroundPositionX: pointerSheenX,
                    mixBlendMode: 'overlay',
                  }}
                />
              </>
            )}
          </div>

          {/* Sisi belakang */}
          {backReady && (
            <div
              aria-hidden={!back}
              className="absolute inset-0"
              style={{
                ...FACE_STYLE,
                transform: reduce ? 'none' : `rotateY(180deg) translateZ(${CAN_DEPTH}px)`,
                opacity: reduce ? (back ? 1 : 0) : 1,
              }}
            >
              {visibleLayers.map((l) => (
                <Shot
                  key={l.id}
                  layer={l}
                  geo={geo}
                  reduce={reduce}
                  back={true}
                  isTop={l.id === topId}
                />
              ))}
              {!reduce && (
                <motion.div
                  aria-hidden="true"
                  className="can-sheen"
                  style={{
                    ...SHEEN_BG_STYLE,
                    opacity: sheenOpacity,
                    backgroundPositionX: sheenX,
                  }}
                />
              )}
            </div>
          )}
        </motion.div>
      </motion.div>
    );
  },
);

Can.displayName = 'Can';
