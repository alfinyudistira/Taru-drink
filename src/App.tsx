import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { ChevronLeft, ChevronRight, Package, Search } from 'lucide-react';
import { PRICE, variants } from './data/variants';
import { useCurtain, type Geo, type Layer } from './hooks/useCurtain';
import Lenis from 'lenis';
import { Front, Scene } from './components/Scene';
import { Fx } from './components/Fx';
import { Sections } from './components/Sections';
import { Modal, type ModalName } from './components/Modals';
import { Can } from './components/Can';
const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID');
const loadBox = (): string[] => { try { const x = JSON.parse(localStorage.getItem('taru-box') ?? '[]'); return Array.isArray(x) ? x.slice(0, 3) : []; } catch { return []; } };
export default function App() {
  const reduce = !!useReducedMotion();
  const { layers, push, settle, cancel, go } = useCurtain();
  const top = layers[layers.length - 1], v = variants[top.i];
  const stage = useRef<HTMLElement>(null), can = useRef<HTMLDivElement>(null);
  const geo = useRef<Geo>({ w: 1, left: 0, right: 1 });
  const drag = useRef<{ x: number; y: number; t: number; lock?: 'x' | 'y'; l?: Layer; v: number; last: number } | null>(null);
  const [box, setBox] = useState(loadBox), [toast, setToast] = useState(''), [loading, setLoading] = useState(!reduce);
  const px = useMotionValue(0), py = useMotionValue(0);
  const [pick, setPick] = useState<{ name: string; note: string; side: number } | null>(null);
  const [modal, setModal] = useState<ModalName>(null);
  const [fav, setFav] = useState<string[]>(() => { try { const x = JSON.parse(localStorage.getItem('taru-fav') ?? '[]'); return Array.isArray(x) ? x : []; } catch { return []; } });
  const glow = useSpring(0, { stiffness: 120, damping: 20 });
  const lenis = useRef<Lenis | null>(null);
  useEffect(() => { try { localStorage.setItem('taru-fav', JSON.stringify(fav)); } catch { /* diblokir */ } }, [fav]);
  useEffect(() => { if (reduce) return; const l = new Lenis({ autoRaf: true }); lenis.current = l; return () => { l.destroy(); lenis.current = null; }; }, [reduce]);
  useEffect(() => { if (modal) lenis.current?.stop(); else lenis.current?.start(); document.documentElement.style.overflow = modal ? 'hidden' : ''; }, [modal]);
  useEffect(() => { glow.set((pick?.side ?? 0) * 60); if (!pick) return; const t = setTimeout(() => setPick(null), 2600); return () => clearTimeout(t); }, [pick, glow]);
  useEffect(() => setPick(null), [top.i]);
  const scrollToId = (id: string) => { const el = document.getElementById(id); if (!el) return; if (lenis.current) lenis.current.scrollTo(el); else el.scrollIntoView(); };
  const select = (i: number) => { setModal(null); if (i !== top.i) settle(push(i > top.i ? 1 : -1, i)); };
  useEffect(() => { const t = setTimeout(() => setLoading(false), 1200); return () => clearTimeout(t); }, []);
  useEffect(() => { try { localStorage.setItem('taru-box', JSON.stringify(box)); } catch { /* penyimpanan diblokir */ } }, [box]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2200); return () => clearTimeout(t); }, [toast]);
  useLayoutEffect(() => {
    const measure = () => { const s = stage.current!.getBoundingClientRect(), c = can.current!.getBoundingClientRect(); geo.current = { w: s.width, left: c.left - s.left, right: c.right - s.left }; };
    measure(); const o = new ResizeObserver(measure); o.observe(stage.current!); o.observe(can.current!); return () => o.disconnect();
  }, []);
  useEffect(() => {
    let sum = 0, locked = false, idle = 0;
    const key = (e: KeyboardEvent) => {
      if (scrollY > innerHeight / 2 || e.repeat || document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1);
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault(); e.stopPropagation(); clearTimeout(idle);
      idle = window.setTimeout(() => { sum = 0; locked = false; }, 220);
      sum += e.deltaX;
      if (!locked && Math.abs(sum) > 50) { locked = true; go(sum > 0 ? 1 : -1); }
    };
    const el = stage.current!;
    addEventListener('keydown', key); el.addEventListener('wheel', wheel, { passive: false });
    return () => { removeEventListener('keydown', key); el.removeEventListener('wheel', wheel); clearTimeout(idle); };
  }, [go]);
  const down = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button || (e.target as Element).closest('button,a,[data-bot]')) return;
    drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, v: 0, last: e.clientX };
  };
  const move = (e: React.PointerEvent) => {
    if (!reduce && (e.pointerType === 'mouse' || drag.current)) { px.set(e.clientX / innerWidth - .5); py.set(e.clientY / innerHeight - .5); }
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.lock) {
      if (Math.hypot(dx, dy) < 9) return;
      d.lock = Math.abs(dx) > Math.abs(dy) * 1.25 ? 'x' : 'y';
      if (d.lock === 'x') e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (d.lock !== 'x' || !dx) return;
    d.v = (e.clientX - d.last) / Math.max(1, e.timeStamp - d.t); d.last = e.clientX; d.t = e.timeStamp;
    const dir = dx < 0 ? 1 : -1;
    if (d.l && d.l.dir !== dir) { cancel(d.l); d.l = undefined; }
    d.l ??= push(dir);
    d.l.p.set(Math.min(.98, Math.abs(dx) / geo.current.w));
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (d.l) {
      const p = d.l.p.get(), speed = -d.v * d.l.dir, idle = e.timeStamp - d.t > 90 ? 0 : speed;
      if (e.type !== 'pointercancel' && (idle > .4 || (p > .3 && idle > -.2)))
        settle(d.l, Math.max(0, idle) * 1000 / geo.current.w);
      else cancel(d.l);
    } else if (!d.lock && e.type === 'pointerup') {
      const r = e.clientX / geo.current.w; if (r < .14) go(-1); if (r > .86) go(1);
    }
  };
  const addId = (id: string) => {
    if (box.length >= 3) { setToast('Kotak sudah penuh'); return; }
    setBox([...box, id]); setToast(`${id.toUpperCase()} masuk kotak (${box.length + 1}/3)`);
  };
  const shared = { box, setBox, addId, fav, setFav, select, current: top.i, setToast };
  const vars = { '--ink': v.ink, '--muted': v.muted, '--accent': v.accent, '--accent-fg': v.accentFg, '--bg': v.bg } as React.CSSProperties;
  return (
    <div style={vars} className="text-[var(--ink)]">
      {loading && <div className="fixed inset-0 z-50 grid place-content-center justify-items-center gap-4 bg-[#EDE0D1] text-[#24140D]"><span className="font-serif text-4xl tracking-[.3em]">TARU</span><div className="h-px w-40 overflow-hidden bg-current/15"><div className="load h-full bg-current" /></div><small className="text-[11px] text-[#5E463A]">An interactive study · alvyxr</small></div>}
      <header className="site-head fixed inset-x-0 top-0 z-40 mx-auto flex max-w-[1440px] items-center justify-between px-[clamp(16px,4vw,56px)] pt-[max(12px,env(safe-area-inset-top))]">
        <a href="./" className="font-serif text-2xl tracking-[.18em]">TARU</a>
        <nav className="hidden gap-8 text-sm font-medium md:flex">{[['Varian', 'varian'], ['Profil Rasa', 'rasa'], ['Rakit Kotak', 'kotak']].map(([t, id]) => <button key={id} onClick={() => scrollToId(id)} className="min-h-11 hover:underline">{t}</button>)}</nav>
        <div className="flex">
          <button onClick={() => setModal('search')} aria-label="Cari" className="grid h-11 w-11 place-items-center"><Search size={19} /></button>
          <button onClick={() => setModal('box')} aria-label={`Kotak, ${box.length} dari 3`} className="relative grid h-11 w-11 place-items-center"><Package size={19} />{box.length > 0 && <motion.b key={box.length} initial={{ scale: .4 }} animate={{ scale: 1 }} className="absolute right-0 top-0 grid h-[18px] w-[18px] place-items-center rounded-full bg-[var(--accent)] text-[10px] text-[var(--accent-fg)]">{box.length}</motion.b>}</button>
        </div>
      </header>
      <main ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDragStart={e => e.preventDefault()} className="stage">
        {layers.map(l => <Scene key={l.id} layer={l} reduce={reduce} mx={px} my={py} glow={glow} onPick={setPick} />)}
        <Can tilt={pick?.side ?? 0} ref={can} layers={layers} geo={geo} reduce={reduce} />
        {layers.map((l, k) => <Front key={l.id} layer={l} above={layers[k + 1]} reduce={reduce} mx={px} my={py} onPick={setPick} />)}
        {pick && <motion.div key={pick.name + pick.note} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} role="status" className="note-card"><b className="block text-sm">{pick.name}</b><span className="text-xs text-[var(--muted)]">{pick.note}</span></motion.div>}
        <section className="info" aria-live="polite">
          <h1 key={v.id} className="title font-serif text-[clamp(20px,2.4vw,38px)] leading-tight">{v.blend}</h1>
          <p className="note text-sm text-[var(--muted)]">{v.note}</p>
          <p className="micro">330 ml · 0% Alkohol</p>
          <button onClick={() => box.length >= 3 ? scrollToId('kotak') : addId(v.id)} className="min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-[var(--accent-fg)] active:scale-95">{box.length >= 3 ? 'Lihat kotakmu' : 'Tambah ke Kotak'}</button>
          <p className="text-[11px] text-[var(--muted)]">{rp(PRICE.can)} / kaleng · 3 kaleng {rp(PRICE.box)} · Harga Konsep</p>
        </section>
        <aside className="spec">{v.scores.map(([k, n]) => <div key={k}><div className="mb-1 flex justify-between text-xs"><span>{k}</span><span className="tabular-nums">{n}</span></div><div className="h-[3px] bg-current/15"><div className="h-full origin-left bg-current transition-transform duration-700" style={{ transform: `scaleX(${n / 100})` }} /></div></div>)}</aside>
        <div className="controls">
          <button onClick={() => go(-1)} aria-label="Varian sebelumnya" className="pill"><ChevronLeft size={20} /></button>
          <div className="grid justify-items-center gap-1.5 text-xs tabular-nums"><span>0{top.i + 1} / 03</span><span className="flex gap-1.5">{variants.map((x, i) => <i key={x.id} className="h-1.5 w-1.5 rounded-full bg-current" style={{ opacity: i === top.i ? 1 : .25 }} />)}</span></div>
          <button onClick={() => go(1)} aria-label="Varian berikutnya" className="pill"><ChevronRight size={20} /></button>
        </div>
        <p className="credit">Concept · Alfin Yudistira</p>
      </main>
      {!loading && <Fx reduce={reduce} variant={top.i} color={v.accent} />}
      <Sections {...shared} about={() => setModal('about')} />
      <Modal name={modal} close={() => setModal(null)} {...shared} />
      <div role="status" className={`pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center transition-opacity ${toast ? 'opacity-100' : 'opacity-0'}`}><span className="rounded-full bg-[var(--ink)] px-4 py-2 text-xs text-[var(--bg)]">{toast}</span></div>
      <svg className="grain" aria-hidden><filter id="n"><feTurbulence baseFrequency=".8" numOctaves="2" /></filter><rect width="100%" height="100%" filter="url(#n)" /></svg>
    </div>
  );
}
