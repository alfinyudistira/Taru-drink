import { useCallback, useRef, useState } from 'react';
import { animate, motionValue, type MotionValue } from 'framer-motion';
export interface Layer { id: number; i: number; dir: -1 | 0 | 1; p: MotionValue<number> }
export interface Geo { w: number; left: number; right: number }
const N = 3;
/** Setiap pergantian menjadi lapisan baru, jadi klik beruntun tidak memotong animasi lama. */
export function useCurtain() {
  const uid = useRef(1);
  const [layers, setLayers] = useState<Layer[]>(() => [{ id: 0, i: 0, dir: 0, p: motionValue(1) }]);
  const ref = useRef(layers); ref.current = layers;
  const set = (next: Layer[]) => { ref.current = next; setLayers(next); };
  const push = useCallback((dir: 1 | -1, i?: number) => {
    const top = ref.current[ref.current.length - 1];
    const l: Layer = { id: uid.current++, i: i ?? (top.i + dir + N) % N, dir, p: motionValue(0) };
    set([...ref.current, l]); return l;
  }, []);
  const settle = useCallback((l: Layer, velocity = 0) => {
    animate(l.p, 1, { type: 'spring', stiffness: 190, damping: 26, velocity, restDelta: 0.002, restSpeed: 0.02, onComplete: () => {
      const k = ref.current.indexOf(l);
      if (k > 0) set(ref.current.slice(k));
    } });
  }, []);
  const cancel = useCallback((l: Layer) => { animate(l.p, 0, { type: 'spring', stiffness: 240, damping: 28, onComplete: () => set(ref.current.filter(x => x !== l)) }); }, []);
  const go = useCallback((dir: 1 | -1) => settle(push(dir)), [push, settle]);
  return { layers, push, settle, cancel, go };
}
