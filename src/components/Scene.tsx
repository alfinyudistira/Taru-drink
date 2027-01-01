import { memo, useRef, type CSSProperties } from 'react';
import {
  motion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import type { Layer } from '../hooks/useCurtain';
import { variants } from '../data/variants';
import { Bit } from './Bit';

export interface PickNote {
  name: string;
  note: string;
  side: number;
}

type PickHandler = (p: PickNote) => void;

interface SceneBaseProps {
  layer: Layer;
  reduce: boolean;
  mx: MotionValue<number>;
  my: MotionValue<number>;
  onPick: PickHandler;
}

interface Spot {
  pos: string;
  d: number;
  rot: number;
  dur: number;
  y: number;
  side: -1 | 1;
}

// Indeks 0–1: depan (besar, tajam, cepat). 2–3: belakang (kecil, lembut, lambat).
const SPOTS: readonly Spot[] = [
  { pos: 'left-[1%] top-[15%] w-[clamp(88px,18vmin,220px)] lg:left-[26%]', d: 46, rot: -14, dur: 5.4, y: -16, side: -1 },
  { pos: 'right-[1%] top-[47%] w-[clamp(80px,16vmin,200px)] lg:right-[25%]', d: 58, rot: 19, dur: 6.7, y: -20, side: 1 },
  { pos: 'right-[9%] top-[13%] w-[clamp(48px,9vmin,108px)] lg:right-[31%]', d: 18, rot: 32, dur: 7.3, y: -9, side: 1 },
  { pos: 'left-[9%] top-[53%] w-[clamp(42px,8vmin,94px)] lg:left-[32%]', d: 12, rot: -27, dur: 6.1, y: -7, side: -1 },
];

const FRONT_INDICES = [0, 1] as const;
const BACK_INDICES = [2, 3] as const;

const BITS: readonly (readonly [left: number, top: number, size: number, rot: number])[] = [
  [6, 9, 5, 40],
  [88, 34, 6, -30],
  [23, 30, 3.5, 80],
  [72, 11, 4, 15],
  [17, 66, 4.5, -60],
  [79, 64, 3.5, 120],
];

const PARALLAX_SPRING = { stiffness: 120, damping: 24, mass: 0.8 } as const;
const BOUNCE_TRANSITION = { bounceStiffness: 260, bounceDamping: 20 } as const;
const TAP_MOTION = { scale: 0.94, rotate: 4 } as const;

const WAVE_STEPS = 20;

const FLOAT_WRAPPER_STYLE: CSSProperties = { willChange: 'transform' };

const clamp = (p: number) => Math.min(1, Math.max(0, p));

/**
 * Tepi tirai bergelombang seperti cairan; rata di awal dan akhir.
 * `keep = true` mempertahankan sisi yang belum tersapu oleh layer di atasnya.
 */
function wave(dir: number, raw: number, keep = false): string {
  const p = clamp(raw);
  const amp = 9 * Math.sin(Math.PI * p);
  const base = dir > 0 ? (1 - p) * 100 : p * 100;
  const pts: string[] = [];

  for (let k = 0; k <= WAVE_STEPS; k++) {
    const y = k * (100 / WAVE_STEPS);
    const offset = amp * (Math.sin(y / 9 + p * 7) + 0.4 * Math.sin(y / 3.7 - p * 5));
    pts.push(`${(base + offset).toFixed(2)}% ${y}%`);
  }

  const x = (dir > 0) !== keep ? 130 : -30;
  return `polygon(${pts.join(',')}, ${x}% 100%, ${x}% 0%)`;
}

function useClip(layer: Layer, reduce: boolean) {
  const clipPath = useTransform(layer.p, (p) => {
    if (reduce || !layer.dir || p >= 1) return 'none';
    if (p <= 0) return layer.dir > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
    return wave(layer.dir, p);
  });

  const opacity = useTransform(layer.p, (p) => (reduce && layer.dir ? clamp(p) : 1));
  return { clipPath, opacity };
}

function useParallax(mx: MotionValue<number>, my: MotionValue<number>) {
  const sx = useSpring(mx, PARALLAX_SPRING);
  const sy = useSpring(my, PARALLAX_SPRING);
  const { scrollY } = useScroll();
  return { sx, sy, scrollY };
}

interface FloatProps {
  i: number;
  layer: Layer;
  reduce: boolean;
  sx: MotionValue<number>;
  sy: MotionValue<number>;
  scrollY: MotionValue<number>;
  onPick: PickHandler;
}

const Float = memo(function Float({
  i,
  layer,
  reduce,
  sx,
  sy,
  scrollY,
  onPick,
}: FloatProps) {
  const spot = SPOTS[i];
  const v = variants[layer.i] ?? variants[0];
  const notePair = v?.bits[i];
  const dragged = useRef(false);

  const depth = spot?.d ?? 0;
  const x = useTransform(sx, (n) => (reduce ? 0 : n * depth));
  const y = useTransform([sy, scrollY], ([py = 0, sc = 0]: number[]) =>
    reduce ? 0 : py * depth - Math.min(sc, 900) * (depth / 500),
  );

  if (!spot || !v || !notePair) return null;

  const [bitName, bitNote] = notePair;
  const floatStyle = reduce
    ? undefined
    : ({
        animationDuration: `${spot.dur}s`,
        '--fy': `${spot.y}px`,
        '--r': `${spot.rot}deg`,
      } as CSSProperties);

  const handleClick = () => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    onPick({ name: bitName, note: bitNote, side: spot.side });
  };

  return (
    <motion.div
      style={reduce ? undefined : { ...FLOAT_WRAPPER_STYLE, x, y }}
      className={`pointer-events-none absolute aspect-square ${spot.pos}`}
    >
      <div className={reduce ? 'h-full' : 'float h-full'} style={floatStyle}>
        <motion.button
          type="button"
          data-bot
          aria-label={`Catatan rasa ${bitName}`}
          drag={!reduce}
          dragSnapToOrigin
          dragElastic={0.4}
          dragTransition={BOUNCE_TRANSITION}
          whileTap={reduce ? undefined : TAP_MOTION}
          onPointerDown={() => {
            dragged.current = false;
          }}
          onDragStart={() => {
            dragged.current = true;
          }}
          onDragEnd={() => {
            // Safety: kalau drag tidak memicu click (misal pointercancel), reset
            window.setTimeout(() => {
              dragged.current = false;
            }, 0);
          }}
          onClick={handleClick}
          className="pointer-events-auto h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
        >
          <span className={`block h-full ${i > 1 ? 'bot-back' : 'bot'}`}>
            <Bit id={v.id} index={i} />
          </span>
        </motion.button>
      </div>
    </motion.div>
  );
});

export interface SceneProps extends SceneBaseProps {
  glow: MotionValue<number>;
}

export const Scene = memo(function Scene({
  layer,
  reduce,
  mx,
  my,
  glow,
  onPick,
}: SceneProps) {
  const v = variants[layer.i] ?? variants[0];
  const clip = useClip(layer, reduce);
  const { sx, sy, scrollY } = useParallax(mx, my);

  if (!v) return null;

  return (
    <motion.div
      data-layer-id={layer.id}
      style={{
        ...clip,
        background: `radial-gradient(ellipse at 50% 42%, transparent 55%, color-mix(in srgb, ${v.shadow} 45%, transparent)), ${v.bg}`,
        color: v.ink,
      }}
      className="curtain absolute inset-0"
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          x: reduce ? 0 : glow,
          background: `radial-gradient(ellipse 42% 48% at 50% 44%, ${v.glow}, transparent 70%)`,
        }}
      />
      <div className="word" aria-hidden="true" style={{ color: v.accent }}>
        {v.name}
      </div>
      {BITS.map(([l, t, w, r], k) => (
        <span
          key={k}
          className="bit"
          style={{ left: `${l}%`, top: `${t}%`, width: `${w}vmin`, rotate: `${r}deg` }}
          aria-hidden="true"
        >
          <Bit id={v.id} index={1 - (k % 2)} priority="low" />
        </span>
      ))}
      {BACK_INDICES.map((i) => (
        <Float
          key={i}
          i={i}
          layer={layer}
          reduce={reduce}
          sx={sx}
          sy={sy}
          scrollY={scrollY}
          onPick={onPick}
        />
      ))}
    </motion.div>
  );
});

export interface FrontProps extends SceneBaseProps {
  above?: Layer;
}

export const Front = memo(function Front({
  layer,
  above,
  reduce,
  mx,
  my,
  onPick,
}: FrontProps) {
  const v = variants[layer.i] ?? variants[0];
  const clip = useClip(layer, reduce);
  const { sx, sy, scrollY } = useParallax(mx, my);

  // Sumber tunggal: langsung berlangganan ke progres layer di atasnya agar tidak desinkron.
  const source = above?.p ?? layer.p;
  const hide = useTransform(source, (p) => {
    if (!above || reduce || !above.dir || p <= 0) return 'none';
    if (p >= 1) return above.dir > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)';
    return wave(above.dir, p, true);
  });
  const fade = useTransform(source, (p) => (reduce && above ? 1 - clamp(p) : 1));

  if (!v) return null;

  return (
    <motion.div
      data-layer-id={layer.id}
      style={{ ...clip, color: v.ink }}
      className="curtain pointer-events-none absolute inset-0 z-20"
    >
      <motion.div className="absolute inset-0" style={{ clipPath: hide, opacity: fade }}>
        <div className="absolute inset-0 z-30">
          {FRONT_INDICES.map((i) => (
            <Float
              key={i}
              i={i}
              layer={layer}
              reduce={reduce}
              sx={sx}
              sy={sy}
              scrollY={scrollY}
              onPick={onPick}
            />
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
});
