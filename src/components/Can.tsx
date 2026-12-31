import { forwardRef } from 'react';
import { animate, motion, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import { useEffect, useRef } from 'react';
import type { Layer, Geo } from '../hooks/useCurtain';
import { variants, type Variant } from '../data/variants';
const metal = (c: string) => `linear-gradient(90deg,#0006,${c} 9%,#fff 22%,${c} 34%,${c} 62%,#fff9 76%,${c} 86%,#0007)`;
/** 0..1 = posisi tepi tirai saat melintasi lebar kaleng */
function across(l: Layer, p: number, g: Geo) {
  if (!l.dir) return 1;
  const edge = l.dir > 0 ? g.w * (1 - p) : g.w * p;
  return Math.min(1, Math.max(0, (l.dir > 0 ? g.right - edge : edge - g.left) / (g.right - g.left || 1)));
}
function Label({ v }: { v: Variant }) {
  const fg = v.id === 'kala' ? '#3A1C0C' : '#F8EEE2';
  if (v.imageUrl) return <img src={v.imageUrl} alt="" className="h-full w-full object-cover" />;
  return (
    <div className="flex h-full flex-col items-center justify-between py-[9%] text-center" style={{ background: v.label, color: fg, containerType: 'inline-size' }}>
      <span className="font-serif text-[13cqw] tracking-[.2em]">TARU</span>
      <span className="w-full border-y py-[5%] font-serif text-[27cqw] leading-none" style={{ borderColor: v.id === 'bara' ? '#D9B56B' : v.accent }}>{v.name}</span>
      <span className="px-[14%] text-[6.5cqw] leading-snug">{v.blend}<br />330 ml</span>
    </div>
  );
}
function Back({ v }: { v: Variant }) {
  return <div className="flex h-full flex-col justify-center gap-[4%] px-[10%] text-center" style={{ background: v.label, color: v.id === 'kala' ? '#3A1C0C' : '#F8EEE2', containerType: 'inline-size' }}>
    <b className="font-serif text-[13cqw] font-medium">Komposisi</b><span className="text-[7.5cqw] leading-relaxed">{v.parts.join(' · ')}</span><span className="text-[7cqw] leading-snug">{v.ritual}</span><span className="text-[6cqw] opacity-80">330 ml · 0% Alkohol · Konsep</span></div>;
}
function Skin({ layer, above, geo, reduce, spin }: { spin: MotionValue<number>; layer: Layer; above?: Layer; geo: React.RefObject<Geo>; reduce: boolean }) {
  const v = variants[layer.i];
  const q = useTransform(layer.p, p => across(layer, p, geo.current!));
  // selalu panggil hook dengan sumber yang stabil
  const qa = useTransform(above?.p ?? layer.p, p => above ? across(above, p, geo.current!) : 0);
  const x = useTransform(() => reduce ? '0%' : `${layer.dir * (1 - q.get()) * 100 - (above?.dir ?? 0) * qa.get() * 100}%`);
  const turn = useTransform(spin, s => `${-((((s % 1) + 1) % 1) * 200)}%`);
  const o = useTransform(layer.p, p => !layer.dir ? 1 : reduce ? p : q.get());
  return (
    <>
      <motion.div className="absolute inset-0" style={{ opacity: o, background: metal(v.metal) }} />
      <motion.div className="absolute inset-x-0 bottom-[9%] top-[12%] overflow-hidden" style={{ x, opacity: reduce ? o : 1 }}>
        <motion.div className="relative h-full" style={{ x: turn }}>{[0, 1, 2].map(k => <div key={k} className="absolute inset-y-0 w-full" style={{ left: `${k * 100}%` }}>{k === 1 ? <Back v={v} /> : <Label v={v} />}</div>)}</motion.div>
      </motion.div>
      <motion.div className="absolute inset-0" style={{ opacity: o, boxShadow: `inset 5px 0 7px -3px ${v.rim}, inset -5px 0 7px -3px ${v.rim}`, zIndex: 1 }} />
    </>
  );
}
export const Can = forwardRef<HTMLDivElement, { layers: Layer[]; geo: React.RefObject<Geo>; reduce: boolean; tilt: number }>(({ layers, geo, reduce, tilt }, ref) => {
  const spin = useMotionValue(0), start = useRef(0);
  const top = layers[layers.length - 1].id;
  useEffect(() => { spin.set(0); }, [top, spin]);
  const settle = (v: number, velocity = 0) => animate(spin, v, { type: 'spring', stiffness: 90, damping: 18, velocity });
  return (
  <motion.div ref={ref} animate={{ rotate: reduce ? 0 : tilt * 5 }} transition={{ type: 'spring', stiffness: 160, damping: 14 }} className="can" data-bot tabIndex={0}
    onPanStart={() => { spin.stop(); start.current = spin.get(); }}
    onPan={(_, i) => spin.set(start.current - i.offset.x / 320)}
    onPanEnd={(_, i) => settle(Math.round((spin.get() - i.velocity.x / 1600) * 2) / 2, -i.velocity.x / 320)}
    onKeyDown={e => { if (e.key === 'Enter') settle(spin.get() + 0.5); }} role="button" aria-label={`Kaleng TARU ${variants[layers[layers.length - 1].i].name}, 330 ml`}>
    <div className="lid" />
    <span className="hint">⟲ geser kaleng 360°</span>
    <div className="body">
      {layers.map((l, k) => <Skin key={l.id} layer={l} above={layers[k + 1]} geo={geo} reduce={reduce} spin={spin} />)}
      <div className="shade" />
    </div>
    <div className="base" />
    <div className="contact" style={{ backgroundColor: variants[layers[layers.length - 1].i].shadow }} />
  </motion.div>
  );
});
