import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

/* ============================================================
   Constants
   ============================================================ */
interface Particle {
  x: number;
  y: number;
  r: number;
  v: number;
  dx: number;
  dy: number;
  /** Fase untuk wobble sinus — satu per particle agar tidak sinkron. */
  phase: number;
}

const BUBBLE_CUTOFF = 520;
const MAGNET_SELECTOR = '.pill,.chip,.cta,.info button';
const INTERACTIVE_SELECTOR = 'button:not(:disabled),a,.can';
const COLOR_LERP_MS = 280;
const FADE_RANGE = 180; // px sebelum cutoff untuk mulai fade out

/** Idle detection — bubble slow down bila tidak ada interaksi. */
const IDLE_THRESHOLD_MS = 5_000;

/** Reveal stagger — delay per h2 dalam satu host. */
const REVEAL_STAGGER_MS = 80;

/** Master volume untuk seluruh suara. */
const MASTER_GAIN = 0.9;

/* ============================================================
   Audio helpers
   ============================================================ */
function getAudioContextCtor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? win.webkitAudioContext;
}

/* ============================================================
   Color lerp — support hex DAN rgb/rgba
   ============================================================ */
type RGB = readonly [number, number, number];

function parseColor(input: string): RGB | null {
  const s = input.trim();

  // Hex: #fff atau #ffffff
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(s);
  if (hex) {
    const raw = hex[1]!;
    const full =
      raw.length === 3
        ? raw
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : raw;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
  }

  // rgb() / rgba()
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (rgb) {
    return [parseInt(rgb[1]!, 10), parseInt(rgb[2]!, 10), parseInt(rgb[3]!, 10)] as const;
  }

  return null;
}

function lerpColor(a: string, b: string, t: number): string {
  if (t >= 1) return b;
  if (t <= 0) return a;
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return b;
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

/* ============================================================
   Fizz synthesis — variant-aware + attack ramp
   ============================================================ */

/**
 * Bunyi buka kaleng dan desis soda, disintesis tanpa file audio.
 * @param pitchShift    1.0 = default, >1 = lebih tajam, <1 = lebih dalam
 * @param destination   Node audio tujuan (biasanya masterGain)
 */
function fizz(ctx: AudioContext, destination: AudioNode, pitchShift = 1) {
  try {
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.5));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    for (let i = 0; i < len; i++) {
      const decay = Math.exp((-i / len) * (i < 900 ? 1 : 6));
      const grain = i < 900 || Math.random() > 0.6 ? 1 : 0.15;
      data[i] = (Math.random() * 2 - 1) * decay * grain;
    }

    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    src.buffer = buf;
    filter.type = 'highpass';
    filter.frequency.value = 2500 * pitchShift;

    // Attack ramp — mencegah klik digital di awal suara
    const t0 = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.12, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);

    src.connect(filter).connect(gain).connect(destination);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start();
  } catch {
    /* abaikan jika Web Audio diblokir browser */
  }
}

/* ============================================================
   Runtime hooks — reaktif terhadap perubahan OS setting
   ============================================================ */

/** Deteksi reduced-motion secara reaktif (bukan hanya saat mount). */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}

/* ============================================================
   Adaptive particle count
   ============================================================ */

/**
 * Tentukan jumlah particle berdasarkan:
 * - Save-Data header (user minta hemat) → 24
 * - Device memory rendah (< 4 GB) → 40
 * - Layar kecil (< 700px) → 34
 * - Default → 70
 */
function getAdaptiveParticleCount(): number {
  if (typeof window === 'undefined') return 50;

  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };

  // Save-Data mode — kurangi agresif
  if (nav.connection?.saveData) return 24;

  // RAM rendah — kurangi sedang
  if ((nav.deviceMemory ?? 8) < 4) return 40;

  // Layar kecil
  return window.innerWidth < 700 ? 34 : 70;
}

/* ============================================================
   Component
   ============================================================ */

export interface FxProps {
  reduce: boolean;
  variant: number;
  color: string;
}

export function Fx({ reduce, variant, color }: FxProps) {
  const cv = useRef<HTMLCanvasElement>(null);
  const cur = useRef<HTMLDivElement>(null);
  const ac = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const prevVariant = useRef(variant);
  const [on, setOn] = useState(false);

  // Runtime reduce detection — bila OS setting berubah saat tab terbuka
  const runtimeReduce = usePrefersReducedMotion();
  const effectiveReduce = reduce || runtimeReduce;

  // Color state untuk lerp di canvas
  const ink = useRef({
    prev: color,
    current: color,
    start: 0,
  });

  // Update target warna saat `color` berubah → capture posisi prev
  useEffect(() => {
    if (ink.current.current === color) return;
    ink.current.prev = ink.current.current;
    ink.current.current = color;
    ink.current.start = performance.now();
  }, [color]);

  // Cleanup AudioContext + master gain saat unmount
  useEffect(() => {
    return () => {
      const ctx = ac.current;
      const master = masterRef.current;
      ac.current = null;
      masterRef.current = null;
      try {
        master?.disconnect();
      } catch {
        /* noop */
      }
      if (ctx && ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    };
  }, []);

  // Suspend audio saat tab hidden → hemat battery
  useEffect(() => {
    const handleVis = () => {
      const ctx = ac.current;
      if (!ctx || ctx.state === 'closed') return;
      if (document.hidden && ctx.state === 'running') void ctx.suspend().catch(() => {});
      else if (!document.hidden && ctx.state === 'suspended' && on)
        void ctx.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, [on]);

  // Play fizz saat varian berubah — pitch berbeda per varian
  useEffect(() => {
    if (prevVariant.current === variant) return;
    prevVariant.current = variant;
    const ctx = ac.current;
    if (!on || !ctx || ctx.state === 'closed') return;

    const dest = masterRef.current ?? ctx.destination;
    // 3 varian → pitch berbeda: rendah / sedang / tinggi
    const pitch = 1 + ((variant % 3) - 1) * 0.14;

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => fizz(ctx, dest, pitch))
        .catch(() => {});
    } else {
      fizz(ctx, dest, pitch);
    }
  }, [variant, on]);

  // Progress baca (--read), parallax scroll (--sy), reveal heading (stagger)
  useEffect(() => {
    const root = document.documentElement;
    let scrollRaf = 0;

    const writeScroll = () => {
      scrollRaf = 0;
      const maxScroll = Math.max(1, root.scrollHeight - window.innerHeight);
      const read = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      root.style.setProperty('--read', String(read));
      root.style.setProperty(
        '--sy',
        effectiveReduce ? '0' : String(Math.min(window.scrollY, window.innerHeight)),
      );
    };

    const scheduleScroll = () => {
      if (!scrollRaf) scrollRaf = requestAnimationFrame(writeScroll);
    };

    writeScroll();
    window.addEventListener('scroll', scheduleScroll, { passive: true });
    window.addEventListener('resize', scheduleScroll, { passive: true });

    const revealed: HTMLElement[] = [];
    const hosts: HTMLElement[] = [];
    let io: IntersectionObserver | undefined;

    if (!effectiveReduce && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('shown');
          io?.unobserve(entry.target);
        }
      });

      // Per-host stagger index — reset tiap ganti host
      let stagger = 0;

      document.querySelectorAll<HTMLElement>('.h2').forEach((heading) => {
        heading.classList.add('reveal');
        revealed.push(heading);

        const host = heading.parentElement;
        if (host && !hosts.includes(host)) {
          host.classList.add('reveal-host');
          hosts.push(host);
          io?.observe(host);
          stagger = 0; // host baru → reset index
        }

        // Set --stagger per h2 → CSS transition-delay via var
        heading.style.setProperty('--stagger', `${stagger * REVEAL_STAGGER_MS}ms`);
        stagger++;
      });
    }

    return () => {
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      window.removeEventListener('scroll', scheduleScroll);
      window.removeEventListener('resize', scheduleScroll);
      io?.disconnect();
      revealed.forEach((el) => {
        el.classList.remove('reveal');
        el.style.removeProperty('--stagger');
      });
      hosts.forEach((el) => el.classList.remove('reveal-host'));
    };
  }, [effectiveReduce]);

  // Bubbles canvas, spotlight, magnet tombol, kursor kustom
  useEffect(() => {
    if (effectiveReduce) return;
    const canvas = cv.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const root = document.documentElement;
    const pointer = { x: -999, y: -999 };
    const count = getAdaptiveParticleCount();

    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 4,
      v: 0.3 + Math.random() * 0.7,
      dx: 0,
      dy: 0,
      phase: Math.random() * Math.PI * 2,
    }));

    let vw = Math.max(1, window.innerWidth);
    let vh = Math.max(1, window.innerHeight);
    let raf = 0;
    let lastTime = 0;
    let magnet: HTMLElement | null = null;
    /** Timestamp interaksi terakhir — untuk idle detection. */
    let lastInteraction = performance.now();

    const size = () => {
      vw = Math.max(1, window.innerWidth);
      vh = Math.max(1, window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const releaseMagnet = () => {
      if (magnet) {
        magnet.style.translate = '';
        magnet.style.transition = '';
        magnet = null;
      }
    };

    const hideCursor = () => {
      pointer.x = -999;
      pointer.y = -999;
      releaseMagnet();
      if (cur.current) cur.current.style.opacity = '0';
    };

    const shouldAnimate = () => {
      if (document.hidden) return false;
      if (window.scrollY > BUBBLE_CUTOFF) return false;
      if (performance.now() - lastInteraction > IDLE_THRESHOLD_MS) return false;
      return true;
    };

    const stop = () => {
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const start = () => {
      if (raf) return;
      if (!shouldAnimate()) return;
      lastTime = 0;
      raf = requestAnimationFrame(tick);
    };

    const handlePointer = (e: PointerEvent) => {
      lastInteraction = performance.now();
      pointer.x = e.clientX;
      pointer.y = e.clientY;

      if (e.pointerType !== 'touch') {
        root.style.setProperty('--lx', `${e.clientX}px`);
        root.style.setProperty('--ly', `${e.clientY}px`);
      }

      if (e.pointerType !== 'mouse') {
        // Touch — tetap restart loop, tapi skip magnet & cursor
        start();
        return;
      }

      if (magnet && !magnet.isConnected) releaseMagnet();

      const target = e.target instanceof Element ? e.target : null;
      const nextMagnet = target?.closest<HTMLElement>(MAGNET_SELECTOR) ?? null;

      if (nextMagnet !== magnet) {
        releaseMagnet();
        // Set transition sekali saat magnet di-assign → smooth follow
        if (nextMagnet && !nextMagnet.matches(':disabled')) {
          nextMagnet.style.transition = 'translate 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)';
        }
      }
      magnet = nextMagnet;

      if (nextMagnet && !nextMagnet.matches(':disabled')) {
        const r = nextMagnet.getBoundingClientRect();
        nextMagnet.style.translate = `${(e.clientX - r.x - r.width / 2) * 0.22}px ${(e.clientY - r.y - r.height / 2) * 0.3}px`;
      }

      const cursorEl = cur.current;
      if (cursorEl) {
        const overInteractive = Boolean(target?.closest(INTERACTIVE_SELECTOR));
        cursorEl.style.opacity = '1';
        cursorEl.style.transform = `translate(${e.clientX}px,${e.clientY}px) scale(${overInteractive ? 1.9 : 1})`;
      }

      // Restart bubble loop bila sedang idle
      start();
    };

    const tick = (now: number) => {
      if (!shouldAnimate()) {
        raf = 0;
        return;
      }

      const dt = lastTime ? Math.min(50, now - lastTime) : 16.667;
      lastTime = now;
      const step = dt / 16.667;
      const damp = Math.pow(0.95, step);

      // Fade out bubbles mendekati cutoff → transisi halus
      const distanceToCutoff = Math.max(0, BUBBLE_CUTOFF - window.scrollY);
      const fade = Math.min(1, distanceToCutoff / FADE_RANGE);
      canvas.style.opacity = String(fade);

      // Warna interpolasi halus antar varian
      const t = Math.min(1, (performance.now() - ink.current.start) / COLOR_LERP_MS);
      const liveColor = lerpColor(ink.current.prev, ink.current.current, t);

      ctx.clearRect(0, 0, vw, vh);
      ctx.strokeStyle = liveColor;
      ctx.fillStyle = liveColor;

      for (const p of particles) {
        // Size-speed: bubble besar lebih lambat
        const sizeFactor = 1 - (p.r - 1) / 7;
        p.y -= (p.v * step * sizeFactor) / vh;

        // Wobble organik — sinus dengan fase unik per bubble
        const wobble = Math.sin(now / 900 + p.phase) * 0.4;
        p.x += (wobble * step) / vw;

        // Wrapping: kiri-kanan (dari wobble), atas-bawah (dari naik)
        if (p.y < -0.02) {
          p.y = 1.02;
          p.x = Math.random();
          p.dx = 0;
          p.dy = 0;
        }
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;

        const x = p.x * vw + p.dx;
        const y = p.y * vh + p.dy;
        const ex = x - pointer.x;
        const ey = y - pointer.y;
        const dist = Math.hypot(ex, ey) || 1;

        if (dist < 100) {
          p.dx += (ex / dist) * 2.4 * step;
          p.dy += (ey / dist) * 2.4 * step;
        }

        p.dx *= damp;
        p.dy *= damp;

        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.arc(x, y, p.r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 0.5;
        ctx.fillRect(x - p.r / 3, y - p.r / 3, 1.5, 1.5);
      }

      raf = requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      if (shouldAnimate()) start();
      else {
        stop();
        canvas.style.opacity = '0';
      }
    };

    const handleScroll = () => {
      lastInteraction = performance.now();
      releaseMagnet();
      syncLoop();
    };

    size();
    syncLoop();

    window.addEventListener('resize', size, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pointermove', handlePointer, { passive: true });
    window.addEventListener('pointerdown', handlePointer, { passive: true });
    window.addEventListener('blur', hideCursor);
    document.addEventListener('visibilitychange', syncLoop);
    root.addEventListener('pointerleave', hideCursor);

    return () => {
      stop();
      releaseMagnet();
      window.removeEventListener('resize', size);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pointermove', handlePointer);
      window.removeEventListener('pointerdown', handlePointer);
      window.removeEventListener('blur', hideCursor);
      document.removeEventListener('visibilitychange', syncLoop);
      root.removeEventListener('pointerleave', hideCursor);
    };
  }, [effectiveReduce]);

  const toggleSound = () => {
    if (on) {
      setOn(false);
      return;
    }

    const Ctor = getAudioContextCtor();
    if (!Ctor) return;

    try {
      const ctx = ac.current && ac.current.state !== 'closed' ? ac.current : new Ctor();
      ac.current = ctx;

      // Buat master gain sekali saja — titik kontrol volume tunggal
      if (!masterRef.current) {
        const master = ctx.createGain();
        master.gain.value = MASTER_GAIN;
        master.connect(ctx.destination);
        masterRef.current = master;
      }

      const dest = masterRef.current;
      const pitch = 1 + ((variant % 3) - 1) * 0.14;

      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => fizz(ctx, dest, pitch))
          .catch(() => {});
      } else {
        fizz(ctx, dest, pitch);
      }
      setOn(true);
    } catch {
      setOn(false);
    }
  };

  return (
    <>
      <div className="progress" aria-hidden="true" />
      <div className="light" aria-hidden="true" />
      {!effectiveReduce && (
        <>
          <canvas ref={cv} className="bubbles" aria-hidden="true" />
          <div ref={cur} className="cursor" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="sound"
        aria-pressed={on}
        aria-label={on ? 'Matikan suara' : 'Nyalakan suara'}
        title={on ? 'Matikan suara' : 'Nyalakan suara'}
        onClick={toggleSound}
      >
        {on ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    </>
  );
}
