import { forwardRef, useEffect, useState } from 'react';
import { motion, useTransform } from 'framer-motion';
import type { Layer, Geo } from '../hooks/useCurtain';
import { variants } from '../data/variants';
import { canSrc } from '../data/assets';
/** kaleng baru tersingkap tepat saat tepi tirai melintasinya */
function Shot({ layer, geo, reduce, back }: { layer: Layer; geo: React.RefObject<Geo>; reduce: boolean; back: boolean }) {
  const v = variants[layer.i];
  const q = useTransform(layer.p, p => { const g = geo.current!, edge = layer.dir > 0 ? g.w * (1 - p) : g.w * p; return !layer.dir || p >= 1 ? 1 : Math.min(1, Math.max(0, (layer.dir > 0 ? g.right - edge : edge - g.left) / (g.right - g.left || 1))); });
  const clipPath = useTransform(q, n => reduce || n >= 1 ? 'none' : layer.dir > 0 ? `inset(-5% -10% -5% ${(1 - n) * 100}%)` : `inset(-5% ${(1 - n) * 100}% -5% -10%)`);
  const opacity = useTransform(layer.p, p => reduce && layer.dir ? Math.min(1, p) : 1);
  // lapisan di bawah disembunyikan setelah tertutup penuh
  return <motion.div className="absolute inset-0" style={{ clipPath, opacity }}><img src={canSrc(v.id, back)} alt="" draggable={false} className="can-img" /></motion.div>;
}
export const Can = forwardRef<HTMLDivElement, { layers: Layer[]; geo: React.RefObject<Geo>; reduce: boolean; tilt: number }>(({ layers, geo, reduce, tilt }, ref) => {
  const [back, setBack] = useState(false);
  const top = layers[layers.length - 1];
  useEffect(() => setBack(false), [top.id]);
  return (
    <motion.div ref={ref} data-bot tabIndex={0} role="button" aria-label={`Kaleng TARU ${variants[top.i].name}. Ketuk untuk membalik`} className="can"
      animate={{ rotate: reduce ? 0 : tilt * 5 }} transition={{ type: 'spring', stiffness: 160, damping: 14 }}
      onTap={() => setBack(b => !b)}>
      <span className="hint">ketuk untuk balik kaleng</span>
      <motion.div key={String(back)} className="absolute inset-0" initial={{ scaleX: 0.55 }} animate={{ scaleX: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 18 }}>
        {layers.slice(-2).map(l => <Shot key={l.id} layer={l} geo={geo} reduce={reduce} back={back} />)}
      </motion.div>
    </motion.div>
  );
});
