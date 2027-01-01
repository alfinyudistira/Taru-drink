import { useState, type ReactNode } from 'react';
import { BIT_FILES, REMOTE, asset } from '../data/assets';
import { botanicals } from './Botanicals';
import type { Variant } from '../data/variants';
/** foto bila tersedia; kembali ke gambar vektor kalau gagal dimuat */
function Photo({ src, fallback }: { src: string; fallback: ReactNode }) {
  const [bad, setBad] = useState(false);
  return bad ? fallback : <img src={src} alt="" draggable={false} decoding="async" onError={() => setBad(true)} className="h-full w-full object-contain" />;
}
export function bit(id: Variant['id'], i: number) {
  const name = BIT_FILES[id][i % 2], src = i < 2 ? asset(name) ?? REMOTE[name] : asset(name);
  return src ? <Photo key={src} src={src} fallback={botanicals[id][i]} /> : botanicals[id][i];
}
