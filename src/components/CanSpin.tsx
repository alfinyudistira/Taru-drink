import { useEffect, useRef } from 'react';
import type { MotionValue } from 'framer-motion';
import { asset, canSrc } from '../data/assets';

const FRAMES = 36;
const cache = new Map<string, HTMLImageElement>();

function load(url: string) {
  let img = cache.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    cache.set(url, img);
  }
  return img;
}

export default function CanSpin({ id, rotY }: { id: string; rotY: MotionValue<number> }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const front = load(canSrc(id, false) ?? '');
    const back = load(canSrc(id, true) ?? '');
    const sheet = load(asset(`${id}-can-spin`) ?? '');

    const draw = () => {
      const deg = ((rotY.get() % 360) + 360) % 360;
      const f = Math.round(deg / (360 / FRAMES)) % FRAMES;
      // Saat diam pakai gambar 2D asli (tajam); saat berputar pakai sprite.
      const still = f === 0 ? front : f === FRAMES / 2 ? back : null;
      const ready = (i: HTMLImageElement) => i.complete && i.naturalWidth > 0;
      if (still && ready(still)) {
        ctx.clearRect(0, 0, 600, 1200);
        ctx.drawImage(still, 0, 0, 600, 1200);
      } else if (ready(sheet)) {
        ctx.clearRect(0, 0, 600, 1200);
        ctx.drawImage(sheet, (f % 6) * 320, Math.floor(f / 6) * 640, 320, 640, 0, 0, 600, 1200);
      }
    };

    const imgs = [front, back, sheet];
    imgs.forEach((i) => i.addEventListener('load', draw));
    const stop = rotY.on('change', draw);
    draw();
    return () => {
      stop();
      imgs.forEach((i) => i.removeEventListener('load', draw));
    };
  }, [id, rotY]);

  return <canvas ref={ref} width={600} height={1200} className="can-img" />;
}
