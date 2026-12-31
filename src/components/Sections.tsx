import { motion } from 'framer-motion';
import { Heart, X } from 'lucide-react';
import { variants } from '../data/variants';
import { botanicals } from './Botanicals';
import { rp, total, type Shared } from './Shared';
const STEPS = [['Seleksi botani', 'Kopi ceri, daun, dan rimpang dipilih saat aromanya penuh.'], ['Seduh dingin', 'Hingga 18 jam di suhu rendah, supaya rasa keluar pelan tanpa getir.'], ['Karbonasi mikro', 'Gelembung halus ditambahkan terakhir agar wangi tetap utuh.']];
export function Sections({ box, setBox, addId, fav, setFav, select, current, setToast, about }: Shared & { about: () => void }) {
  const v = variants[current];
  return (
    <div className="cream" style={{ '--bg': '#FBF1E4', '--ink': '#2A160C', '--muted': '#5E463A', '--accent': v.bg, '--accent-fg': '#FFF6EC' } as React.CSSProperties}>
      <svg className="drip" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden><path fill={v.bg} d="M0 0H1200V40C1160 40 1160 96 1130 96S1100 34 1050 36S990 70 940 58S900 30 850 34S830 118 800 118S772 44 720 42S650 76 590 62S540 30 480 36S456 92 426 92S400 40 340 38S270 72 214 60S170 34 130 40S110 106 82 106S60 44 0 46Z" /></svg>
      <section id="varian" className="wrap">
        <h2 className="h2 mb-8">Pilih kalengmu</h2>
        <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 md:grid md:grid-cols-3">{variants.map((x, i) => (
          <article key={x.id} className="card group w-[78%] shrink-0 snap-center md:w-auto" style={{ background: x.bg, color: x.ink }}>
            <div className="flex items-start justify-between"><h3 className="display text-6xl" style={{ color: x.accent }}>{x.name}</h3><button aria-pressed={fav.includes(x.id)} aria-label={`Favoritkan ${x.name}`} onClick={() => setFav(fav.includes(x.id) ? fav.filter(f => f !== x.id) : [...fav, x.id])} className="grid h-11 w-11 place-items-center"><Heart size={18} fill={fav.includes(x.id) ? 'currentColor' : 'none'} /></button></div>
            <button onClick={() => { select(i); scrollTo({ top: 0, behavior: 'smooth' }); }} aria-label={`Lihat ${x.name} di panggung`} className="relative mx-auto my-4 block h-64 w-full">
              <span className="mini" style={{ background: x.label, color: x.id === 'kala' ? '#3A1C0C' : '#F8EEE2' }}><b>TARU</b><em>{x.name}</em><small>330 ml</small></span>
              <span className="absolute left-2 top-6 w-20 -rotate-12 transition-transform duration-500 group-hover:-translate-y-3">{botanicals[x.id][0]}</span>
              <span className="absolute bottom-4 right-3 w-16 rotate-12 transition-transform duration-500 group-hover:translate-y-2">{botanicals[x.id][1]}</span>
            </button>
            <div className="flex items-center justify-between gap-3"><p className="text-sm">{x.blend}</p><button onClick={() => addId(x.id)} className="chip shrink-0" style={{ background: x.accent, color: x.accentFg, borderColor: x.accent }}>+ Kotak</button></div>
          </article>))}</div>
      </section>
      <section className="wrap grid gap-10 lg:grid-cols-[5fr_7fr]">
        <h2 className="h2">Diseduh pelan.<br />Diteguk dingin.</h2>
        <ol>{STEPS.map(([t, d], i) => <motion.li key={t} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-10%' }} className="flex gap-6 border-t border-current/20 py-8"><span className="font-serif text-5xl">{i + 1}</span><div><h3 className="font-serif text-2xl">{t}</h3><p className="mt-2 max-w-md text-[var(--muted)]">{d}</p></div></motion.li>)}</ol>
      </section>
      <section id="rasa" className="wrap">
        <h2 className="h2">Atlas rasa</h2>
        <div className="mt-6 flex gap-2">{variants.map((x, i) => <button key={x.id} aria-pressed={i === current} onClick={() => select(i)} className="chip">{x.name}</button>)}</div>
        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <div className="tile grid content-center gap-5 md:col-span-2 md:row-span-2">{v.scores.map(([k, n]) => <div key={k}><div className="mb-1 flex justify-between text-sm"><span>{k}</span><span className="tabular-nums">{n}</span></div><div className="h-2 overflow-hidden rounded-full bg-current/10"><div className="h-full origin-left rounded-full transition-transform duration-700" style={{ background: v.bg, transform: `scaleX(${n / 100})` }} /></div></div>)}</div>
          <div className="tile md:col-span-2" style={{ background: v.bg, color: v.ink }}><h3 className="font-serif text-2xl">Cara menyajikan</h3><p className="mt-2">{v.ritual}</p></div>
          <div className="tile"><p className="display text-6xl">0%</p><p className="text-sm">Alkohol</p></div>
          <div className="tile"><h3 className="font-serif text-xl">Bahan</h3><p className="mt-2 text-sm">{v.parts.join(', ')}</p></div>
        </div>
      </section>
      <section id="kotak" className="wrap grid items-center gap-10 lg:grid-cols-2">
        <div><h2 className="h2">Rakit kotak tiga kaleng</h2><p className="mt-3 text-[var(--muted)]">Campur sesukamu. Kotak isi 3 lebih hemat.</p>
          <div className="mt-6 flex flex-wrap gap-2">{variants.map(x => <button key={x.id} disabled={box.length >= 3} onClick={() => addId(x.id)} className="chip disabled:opacity-40">+ {x.name}</button>)}</div></div>
        <div>
          <div className="grid grid-cols-3 gap-3">{[0, 1, 2].map(i => { const x = variants.find(a => a.id === box[i]); return x
            ? <motion.button key={i + x.id} initial={{ y: -16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} onClick={() => setBox(box.filter((_, k) => k !== i))} aria-label={`Keluarkan ${x.name}`} className="relative aspect-[1/2] rounded-2xl font-serif text-lg" style={{ background: x.label, color: x.id === 'kala' ? '#3A1C0C' : '#F8EEE2', boxShadow: `0 16px 24px -12px ${x.shadow}` }}>{x.name}<X size={14} className="absolute right-2 top-2" /></motion.button>
            : <div key={i} className="grid aspect-[1/2] place-items-center rounded-2xl border border-dashed border-current/40 text-xs">Slot {i + 1}</div>; })}</div>
          <p className="mt-5 flex justify-between"><span>{box.length}/3 · Estimasi Demo</span><b>{rp(total(box.length))}</b></p>
          <button disabled={box.length < 3} onClick={() => setToast(`Simulasi demo: ${box.join(', ').toUpperCase()} · ${rp(79000)}. Tidak ada pesanan yang dikirim.`)} className="cta mt-3 w-full disabled:opacity-40">{box.length < 3 ? `Isi ${3 - box.length} slot lagi` : 'Simulasi Pesan'}</button>
        </div>
      </section>
      <footer className="wrap border-t border-current/20 text-sm">
        <p className="font-serif text-[clamp(64px,18vw,240px)] leading-none">TARU</p>
        <p className="mt-6">Concept, Design & Engineering by Alfin Yudistira (@alvyxr) · <a className="underline" href="https://github.com/alfinyudistira" target="_blank" rel="noreferrer">GitHub</a></p>
        <button onClick={about} className="chip mt-4">Tentang Eksperimen Ini</button>
      </footer>
    </div>
  );
}
