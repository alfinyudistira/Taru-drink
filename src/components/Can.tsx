import {
  forwardRef,
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { motion, useTransform } from 'framer-motion';
import type { Geo, Layer } from '../hooks/useCurtain';
import { variants } from '../data/variants';
import { canSrc } from '../data/assets';

const FLIP_SPRING = {
  type: 'spring',
  stiffness: 180,
  damping: 22,
  mass: 0.9,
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

const PERSPECTIVE_STYLE: CSSProperties = {
  perspective: 1100,
};

const INNER_3D_STYLE: CSSProperties = {
  transformStyle: 'preserve-3d',
  willChange: 'transform',
};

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

export interface CanProps {
  layers: Layer[];
  geo: RefObject<Geo>;
  reduce: boolean;
  tilt: number;
}

export const Can = forwardRef<HTMLDivElement, CanProps>(
  ({ layers, geo, reduce, tilt }, ref) => {
    const [back, setBack] = useState(false);
    // Ditunda sesaat agar tidak merebut bandwidth LCP, lalu disiapkan diam-diam
    // supaya flip pertama langsung mulus tanpa kedip kosong.
    const [backReady, setBackReady] = useState(false);

    const top = layers[layers.length - 1];
    const topId = top?.id;
    const activeVariant = (top ? variants[top.i] : undefined) ?? variants[0];
    const visibleLayers = layers.slice(-2);

    useEffect(() => {
      if (backReady) return;
      const timer = window.setTimeout(() => setBackReady(true), 1200);
      return () => clearTimeout(timer);
    }, [backReady]);

    useEffect(() => {
      setBack(false);
    }, [topId]);

    const warmBack = useCallback(() => {
      setBackReady(true);
    }, []);

    const toggleFlip = useCallback(() => {
      setBackReady(true);
      setBack((prev) => !prev);
    }, []);

    const handleKeyDown = useCallback(
      (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleFlip();
        }
      },
      [toggleFlip],
    );

    const variantName = activeVariant?.name ?? 'TARU';

    return (
      <motion.div
        ref={ref}
        data-bot
        tabIndex={0}
        role="button"
        aria-pressed={back}
        aria-label={`Kaleng TARU ${variantName}, sisi ${back ? 'belakang' : 'depan'}. Ketuk atau tekan Enter untuk membalik.`}
        className="can"
        style={PERSPECTIVE_STYLE}
        animate={{ rotate: reduce ? 0 : tilt * 5 }}
        transition={reduce ? { duration: 0 } : TILT_SPRING}
        onPointerEnter={warmBack}
        onFocus={warmBack}
        onClick={toggleFlip}
        onKeyDown={handleKeyDown}
      >
        <span className="hint" aria-hidden="true">
          {back ? 'ketuk untuk lihat depan' : 'ketuk untuk balik kaleng'}
        </span>

        <motion.div
          className="relative h-full w-full"
          style={reduce ? undefined : INNER_3D_STYLE}
          animate={{ rotateY: reduce ? 0 : back ? 180 : 0 }}
          transition={reduce ? { duration: 0 } : FLIP_SPRING}
        >
          {/* Sisi depan */}
          <div
            aria-hidden={back}
            className="absolute inset-0"
            style={{
              ...FACE_STYLE,
              transform: reduce ? 'none' : 'rotateY(0deg) translateZ(0)',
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
          </div>

          {/* Sisi belakang */}
          {backReady && (
            <div
              aria-hidden={!back}
              className="absolute inset-0"
              style={{
                ...FACE_STYLE,
                transform: reduce ? 'none' : 'rotateY(180deg) translateZ(0)',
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
            </div>
          )}
        </motion.div>
      </motion.div>
    );
  },
);

Can.displayName = 'Can';
