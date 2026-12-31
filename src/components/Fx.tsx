import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
/** bunyi buka kaleng dan desis soda, disintesis tanpa file audio */
function fizz(a: AudioContext) {
  const len = a.sampleRate * 0.5, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / len) * (i < 900 ? 1 : 6)) * (i < 900 || Math.random() > 0.6 ? 1 : 0.15);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = 'highpass'; f.frequency.value = 2500; g.gain.value = 0.12; s.connect(f).connect(g).connect(a.destination); s.start();
}
export function Fx({ reduce, variant, color }: { reduce: boolean; variant: number; color: string }) {
  const cv = useRef<HTMLCanvasElement>(null), cur = useRef<HTMLDivElement>(null), ac = useRef<AudioContext | null>(null);
  const [on, setOn] = useState(false), ink = useRef(color); ink.current = color;
  useEffect(() => { if (on && ac.current) fizz(ac.current); }, [variant, on]);
  useEffect(() => {
    const root = document.documentElement;
    const scroll = () => { root.style.setProperty('--sy', String(Math.min(scrollY, innerHeight))); root.style.setProperty('--read', String(scrollY / Math.max(1, root.scrollHeight - innerHeight))); };
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('shown'); }));
    if (!reduce) { document.querySelectorAll('.h2').forEach(h => { h.classList.add('reveal'); io.observe(h.parentElement!); h.parentElement!.classList.add('reveal-host'); }); addEventListener('scroll', scroll, { passive: true }); }
    return () => { removeEventListener('scroll', scroll); io.disconnect(); };
  }, [reduce]);
  useEffect(() => {
    if (reduce) return;
    const c = cv.current!, g = c.getContext('2d')!, M = { x: -999, y: -999 };
    const P = Array.from({ length: innerWidth < 700 ? 34 : 70 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 4, v: 0.3 + Math.random() * 0.7, dx: 0, dy: 0 }));
    let raf = 0, magnet: HTMLElement | null = null;
    const size = () => { c.width = innerWidth; c.height = innerHeight; };
    const release = () => { if (magnet) magnet.style.translate = ''; magnet = null; };
    const move = (e: PointerEvent) => {
      M.x = e.clientX; M.y = e.clientY;
      document.documentElement.style.setProperty('--lx', `${M.x}px`); document.documentElement.style.setProperty('--ly', `${M.y}px`);
      if (e.pointerType !== 'mouse') return;
      const t = (e.target as Element).closest<HTMLElement>('.pill,.chip,.cta,.info button');
      if (t !== magnet) release();
      magnet = t;
      if (t) { const r = t.getBoundingClientRect(); t.style.translate = `${(M.x - r.x - r.width / 2) * 0.22}px ${(M.y - r.y - r.height / 2) * 0.3}px`; }
      const k = cur.current!; k.style.opacity = '1'; k.style.transform = `translate(${M.x}px,${M.y}px) scale(${(e.target as Element).closest('button,a,.can') ? 1.9 : 1})`;
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || scrollY > innerHeight) return;
      g.clearRect(0, 0, c.width, c.height); g.strokeStyle = g.fillStyle = ink.current;
      for (const p of P) {
        p.y -= p.v / c.height; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        const x = p.x * c.width + p.dx, y = p.y * c.height + p.dy, ex = x - M.x, ey = y - M.y, d = Math.hypot(ex, ey) || 1;
        if (d < 100) { p.dx += (ex / d) * 2.4; p.dy += (ey / d) * 2.4; }
        p.dx *= 0.95; p.dy *= 0.95;
        g.globalAlpha = 0.35; g.beginPath(); g.arc(x, y, p.r, 0, 7); g.stroke(); g.globalAlpha = 0.5; g.fillRect(x - p.r / 3, y - p.r / 3, 1.5, 1.5);
      }
    };
    size(); tick(); addEventListener('resize', size); addEventListener('pointermove', move, { passive: true }); addEventListener('pointerdown', move, { passive: true });
    return () => { cancelAnimationFrame(raf); release(); removeEventListener('resize', size); removeEventListener('pointermove', move); removeEventListener('pointerdown', move); };
  }, [reduce]);
  return (
    <>
      <div className="progress" /><div className="light" aria-hidden />
      {!reduce && <><canvas ref={cv} className="bubbles" aria-hidden /><div ref={cur} className="cursor" aria-hidden /></>}
      <button className="sound" aria-pressed={on} aria-label={on ? 'Matikan suara' : 'Nyalakan suara'} onClick={() => { ac.current ??= new AudioContext(); void ac.current.resume(); setOn(!on); }}>{on ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
    </>
  );
}
