import { useRef } from 'react';
import { motion, useScroll, useSpring, useTransform, type MotionValue } from 'framer-motion';
import type { Layer } from '../hooks/useCurtain';
import { variants } from '../data/variants';
import { botanicals } from './Botanicals';
type Pick = (p: { name: string; note: string; side: number }) => void;
interface P { layer: Layer; reduce: boolean; mx: MotionValue<number>; my: MotionValue<number>; onPick: Pick }
// indeks 0-1: depan (besar, tajam, cepat). 2-3: belakang (kecil, lembut, lambat)
const SPOTS = [
  { pos: 'left-[1%] top-[15%] w-[clamp(88px,18vmin,220px)] lg:left-[26%]', d: 46, rot: -14, dur: 5.4, y: -16, side: -1 },
  { pos: 'right-[1%] top-[47%] w-[clamp(80px,16vmin,200px)] lg:right-[25%]', d: 58, rot: 19, dur: 6.7, y: -20, side: 1 },
  { pos: 'right-[9%] top-[13%] w-[clamp(48px,9vmin,108px)] lg:right-[31%]', d: 18, rot: 32, dur: 7.3, y: -9, side: 1 },
  { pos: 'left-[9%] top-[53%] w-[clamp(42px,8vmin,94px)] lg:left-[32%]', d: 12, rot: -27, dur: 6.1, y: -7, side: -1 },
];
const clamp = (p: number) => Math.min(1, Math.max(0, p));
/** tepi tirai bergelombang seperti cairan; rata di awal dan akhir. keep = sisi yang belum tersapu */
function wave(dir: number, raw: number, keep = false) {
  const p = clamp(raw), amp = 9 * Math.sin(Math.PI * p), base = dir > 0 ? (1 - p) * 100 : p * 100;
  const pts = Array.from({ length: 26 }, (_, k) => { const y = k * 4; return `${(base + amp * (Math.sin(y / 9 + p * 7) + 0.4 * Math.sin(y / 3.7 - p * 5))).toFixed(2)}% ${y}%`; });
  const x = (dir > 0) !== keep ? 130 : -30;
  return `polygon(${pts.join(',')}, ${x}% 100%, ${x}% 0%)`;
}
const BITS = [[6, 9, 5, 40], [88, 34, 6, -30], [23, 30, 3.5, 80], [72, 11, 4, 15], [17, 66, 4.5, -60], [79, 64, 3.5, 120]];
function Splash({ c, front }: { c: string; front?: boolean }) {
  const crown = 'M10 62C40 70 48 30 62 24C66 46 84 62 106 58C108 30 122 14 132 8C130 40 146 60 170 56C180 38 196 34 204 36C194 50 196 62 214 60C232 58 244 26 262 20C254 46 262 62 290 60C262 92 210 104 150 104S40 92 10 62Z';
  return <svg className={`splash ${front ? 'z-20' : ''}`} viewBox="0 0 300 120" aria-hidden>
    {front ? <path d="M22 70C60 100 110 82 150 96S240 100 280 68C258 106 204 116 150 116S44 106 22 70Z" fill={c} opacity=".92" /> : <><path d={crown} fill={c} opacity=".85" />{[[44,22,7],[96,12,4],[200,10,6],[282,30,5],[18,40,4]].map(([x,y,r]) => <circle key={x} cx={x} cy={y} r={r} fill={c} />)}</>}
    <path d="M40 78C90 96 200 100 262 74" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="3" strokeLinecap="round" />
  </svg>;
}
function useClip(l: Layer, reduce: boolean) {
  const clipPath = useTransform(l.p, p => reduce || !l.dir || p >= 1 ? 'none' : wave(l.dir, p));
  const opacity = useTransform(l.p, p => reduce && l.dir ? clamp(p) : 1);
  return { clipPath, opacity };
}
function Float({ i, layer, mx, my, onPick }: Omit<P, 'reduce'> & { i: number }) {
  const s = SPOTS[i], v = variants[layer.i], dragged = useRef(false);
  const cfg = { stiffness: 120, damping: 24, mass: 0.8 };
  const sx = useSpring(mx, cfg), sy = useSpring(my, cfg);
  const { scrollY } = useScroll();
  const x = useTransform(sx, n => n * s.d), y = useTransform(() => sy.get() * s.d - Math.min(scrollY.get(), 900) * s.d / 500);
  return (
    <motion.div style={{ x, y }} className={`pointer-events-none absolute aspect-square ${s.pos}`}>
      <div className="float h-full" style={{ animationDuration: `${s.dur}s`, '--fy': `${s.y}px`, '--r': `${s.rot}deg` } as React.CSSProperties}>
        <motion.button data-bot aria-label={`Catatan rasa ${v.bits[i][0]}`} drag dragSnapToOrigin dragElastic={0.4} dragTransition={{ bounceStiffness: 260, bounceDamping: 20 }} whileTap={{ scale: 0.94, rotate: 4 }}
          onPointerDown={() => { dragged.current = false; }} onDragStart={() => { dragged.current = true; }}
          onClick={() => { if (!dragged.current) onPick({ name: v.bits[i][0], note: v.bits[i][1], side: s.side }); }}
          className="pointer-events-auto h-full w-full cursor-grab touch-none select-none active:cursor-grabbing">
          <span className={`block h-full ${i > 1 ? 'bot-back' : 'bot'}`}>{botanicals[v.id][i]}</span>
        </motion.button>
      </div>
    </motion.div>
  );
}
export function Scene({ layer, reduce, glow, ...rest }: P & { glow: MotionValue<number> }) {
  const v = variants[layer.i];
  return (
    <motion.div style={{ ...useClip(layer, reduce), background: `radial-gradient(ellipse at 50% 42%, transparent 55%, color-mix(in srgb, ${v.shadow} 45%, transparent)), ${v.bg}`, color: v.ink }} className="curtain absolute inset-0">
      <motion.div className="pointer-events-none absolute inset-0" style={{ x: glow, background: `radial-gradient(ellipse 42% 48% at 50% 44%, ${v.glow}, transparent 70%)` }} />
      <div className="word" style={{ color: v.accent }}>{v.name}</div>
      <Splash c={v.glow.slice(0, 7)} />
      {BITS.map(([l, t, w, r], k) => <span key={k} className="bit" style={{ left: `${l}%`, top: `${t}%`, width: `${w}vmin`, rotate: `${r}deg` }} aria-hidden>{botanicals[v.id][1 + (k % 2)]}</span>)}
      {[2, 3].map(i => <Float key={i} i={i} layer={layer} {...rest} />)}
    </motion.div>
  );
}
export function Front({ layer, above, reduce, ...rest }: P & { above?: Layer }) {
  const v = variants[layer.i];
  // sumber tunggal: progres & arah lapisan di atas, dibaca saat itu juga agar tidak desinkron
  const hide = useTransform(() => { const p = (above?.p ?? layer.p).get(); return !above || reduce ? 'none' : wave(above.dir, p, true); });
  const fade = useTransform(() => { const p = clamp((above?.p ?? layer.p).get()); return reduce && above ? 1 - p : 1; });
  return (
    <motion.div style={{ ...useClip(layer, reduce), color: v.ink }} className="curtain pointer-events-none absolute inset-0 z-20">
      <motion.div className="absolute inset-0" style={{ clipPath: hide, opacity: fade }}>
        <Splash c={v.glow.slice(0, 7)} front />
        <div className="absolute inset-0 z-30">{[0, 1].map(i => <Float key={i} i={i} layer={layer} {...rest} />)}</div>
      </motion.div>
    </motion.div>
  );
}
