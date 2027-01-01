import {
  memo,
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import {
  motion,
  useInView,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import type { Layer } from '../hooks/useCurtain';
import { variants } from '../data/variants';
import { Bit } from './Bit';

// ============================================================
// Types
// ============================================================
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

// ============================================================
// Constants
// ============================================================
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
const HOVER_MOTION = { scale: 1.06, rotate: 2 } as const;

// Jendela suppression click setelah drag (ms) — cegah "ghost flip" pasca-drag
const DRAG_SUPPRESS_MS = 150;

// 20 → 18 steps: shape sama smooth, 10% lebih hemat compute
const WAVE_STEPS = 18;

const FLOAT_WRAPPER_STYLE: CSSProperties = { willChange: 'transform' };

const clamp = (p: number) => Math.min(1, Math.max(0, p));

// ============================================================
// Wave edge — cairan, rata di awal & akhir
// ============================================================
function wave(dir: number, raw: number, keep = false): string {
  const p = clamp(raw);
  const amp = 9 * Math.sin(Math.PI * p);
  const base = dir > 0 ? (1 - p) * 100 : p * 100;
  const pts: string[] = [];

  for (let k = 0; k <= WAVE_STEPS; k++) {
    const y = k * (100 / WAVE_STEPS);
    const offset = amp * (Math.sin(y / 9 + p * 7) + 0.4 * Math.sin(y / 3.7 - p * 5));
    // toFixed(1) — presisi cukup, lebih hemat vs toFixed(2)
    pts.push(`${(base + offset).toFixed(1)}% ${y.toFixed(1)}%`);
  }

  const x = (dir > 0) !== keep ? 130 : -30;
  return `polygon(${pts.join(',')}, ${x}% 100%, ${x}% 0%)`;
}

// ============================================================
// Hooks
// ============================================================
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

// ============================================================
// Float — satu catatan rasa mengambang, bisa digeser & dipilih
// ============================================================
interface FloatProps {
  i: number;
  layer: Layer;
  reduce: boolean;
  sx: MotionValue<number>;
  sy: MotionValue<number>;
  scrollY: MotionValue<number>;
  onPick: PickHandler;
  /** ID elemen hint screen-reader yang menjelaskan interaksi */
  groupHintId: string;
}

const Float = memo(function Float({
  i,
  layer,
  reduce,
  sx,
  sy,
  scrollY,
  onPick,
  groupHintId,
}: FloatProps) {
  const spot = SPOTS[i];
  const v = variants[layer.i] ?? variants[0];
  const notePair = v?.bits[i];

  // Timestamp drag-end terakhir — pengganti boolean `dragged` yang rawan race
  const lastDragEndRef = useRef(0);

  // Ref untuk mendeteksi apakah Float masih terlihat — pause animasi offscreen
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inView = useInView(wrapperRef, { amount: 0.05 });

  // Callback ref-stable — mencegah re-render tidak perlu saat parent update
  const onPickRef = useRef(onPick);
  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  // Semua hooks harus dipanggil sebelum early return
  const depth = spot?.d ?? 0;
  const x = useTransform(sx, (n) => (reduce ? 0 : n * depth));
  const y = useTransform([sy, scrollY], ([py = 0, sc = 0]: number[]) =>
    reduce ? 0 : py * depth - Math.min(sc, 900) * (depth / 500),
  );

  if (!spot || !v || !notePair) return null;

  const [bitName, bitNote] = notePair;
  const isFront = i < 2;

  const floatStyle: CSSProperties | undefined = reduce
    ? undefined
    : ({
        animationDuration: `${spot.dur}s`,
        '--fy': `${spot.y}px`,
        '--r': `${spot.rot}deg`,
      } as CSSProperties);

  const firePick = () => {
    onPickRef.current({ name: bitName, note: bitNote, side: spot.side });
  };

  const handleClick = () => {
    // Suppress klik bila baru saja selesai drag (browser fire click setelah dragend)
    if (performance.now() - lastDragEndRef.current < DRAG_SUPPRESS_MS) return;
    firePick();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      firePick();
    }
  };

  return (
    <motion.div
      ref={wrapperRef}
      style={reduce ? undefined : { ...FLOAT_WRAPPER_STYLE, x, y }}
      className={`pointer-events-none absolute aspect-square ${spot.pos}`}
      data-bit-index={i}
    >
      <div
        className={reduce || !inView ? 'h-full' : 'float h-full'}
        style={floatStyle}
      >
        <motion.button
          type="button"
          data-bot
          aria-label={`Catatan rasa ${bitName}: ${bitNote}`}
          aria-describedby={groupHintId}
          drag={!reduce}
          dragSnapToOrigin
          dragElastic={0.4}
          dragTransition={BOUNCE_TRANSITION}
          whileTap={reduce ? undefined : TAP_MOTION}
          whileHover={reduce ? undefined : HOVER_MOTION}
          onDragEnd={() => {
            lastDragEndRef.current = performance.now();
          }}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          className="pointer-events-auto h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
        >
          <span className={`block h-full ${!isFront ? 'bot-back' : 'bot'}`}>
            <Bit id={v.id} index={i} />
          </span>
        </motion.button>
      </div>
    </motion.div>
  );
});

// ============================================================
// Scene — background layer (word + bits dekoratif + back floats)
// ============================================================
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
  const hintId = useId();

  if (!v) return null;

  return (
    <motion.div
      data-layer-id={layer.id}
      data-layer-index={layer.i}
      style={{
        ...clip,
        background: `radial-gradient(ellipse at 50% 42%, transparent 55%, color-mix(in srgb, ${v.shadow} 45%, transparent)), ${v.bg}`,
        color: v.ink,
      }}
      className="curtain absolute inset-0"
    >
      <span id={hintId} className="sr-only">
        Catatan rasa bisa diketuk untuk membuka detail, atau digeser untuk
        memindahkan posisinya.
      </span>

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
          groupHintId={hintId}
        />
      ))}
    </motion.div>
  );
});

// ============================================================
// Front — foreground layer (bit interaktif, sinkron clip dari atas)
// ============================================================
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
  const hintId = useId();

  // Sumber tunggal: langsung berlangganan ke progres layer di atasnya agar
  // tidak desinkron saat scroll cepat.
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
      data-layer-index={layer.i}
      style={{ ...clip, color: v.ink }}
      className="curtain pointer-events-none absolute inset-0 z-20"
    >
      <span id={hintId} className="sr-only">
        Catatan rasa bisa diketuk untuk membuka detail, atau digeser untuk
        memindahkan posisinya.
      </span>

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
              groupHintId={hintId}
            />
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
});
