import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { variants } from '../data/variants';
import { canSrc } from '../data/assets';
import { rp, total, type Shared } from './Shared';
export type ModalName = 'search' | 'box' | 'about' | null;
export function Modal({ name, close, box, fav, select }: Shared & { name: ModalName; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), [q, setQ] = useState('');
  useEffect(() => { const d = ref.current!; if (name && !d.open) { setQ(''); d.showModal(); } if (!name && d.open) d.close(); }, [name]);
  const found = variants.map((v, i) => ({ v, i })).filter(({ v }) => `${v.name} ${v.blend} ${v.parts.join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()));
  const row = (i: number) => { const v = variants[i]; return <button key={v.id} onClick={() => { select(i); scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-current/20 p-3 text-left"><img src={canSrc(v.id)} alt="" className="can-thumb h-14 shrink-0" /><span><b className="block text-base">{v.name}</b><span className="text-sm">{v.blend}</span></span></button>; };
  return (
    <dialog ref={ref} onClose={close} onClick={e => { if (e.target === ref.current) close(); }} data-lenis-prevent aria-label="Panel TARU">
      <div className="grid gap-3 p-5">
        <div className="flex items-center justify-between"><h2 className="font-serif text-2xl">{name === 'search' ? 'Cari varian & bahan' : name === 'box' ? 'Kotak & favorit' : 'Tentang eksperimen ini'}</h2><button onClick={close} aria-label="Tutup" className="grid h-11 w-11 place-items-center"><X size={18} /></button></div>
        {name === 'search' && <>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} aria-label="Cari" placeholder="pandan, jahe, gula aren, kopi" className="min-h-11 rounded-xl border border-current/30 bg-transparent px-4 text-base" />
          {found.map(f => row(f.i))}
          {!found.length && <p className="text-sm">Tidak ada yang cocok. Coba “pandan” atau “jahe”.</p>}
        </>}
        {name === 'box' && <>
          <p className="text-sm">Tasting Box {box.length}/3 · {rp(total(box.length))} (Estimasi Demo)<br />{box.join(', ').toUpperCase() || 'Kotak masih kosong.'}</p>
          <h3 className="font-serif text-lg">Favorit</h3>
          {variants.map((v, i) => fav.includes(v.id) ? row(i) : null)}
          {!fav.length && <p className="text-sm">Belum ada favorit. Ketuk ikon hati di katalog.</p>}
        </>}
        {name === 'about' && <p className="text-sm leading-relaxed">Situs ini adalah Personal UI & Motion Concept Showcase oleh Alfin Yudistira (@alvyxr). TARU bukan brand komersial, dan harga hanya simulasi. <a className="underline" href="https://github.com/alfinyudistira" target="_blank" rel="noreferrer">GitHub</a></p>}
      </div>
    </dialog>
  );
}
