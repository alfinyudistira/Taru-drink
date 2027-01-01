import {
  memo,
  useId,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { Variant } from '../data/variants';

const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/* ---------------- Gradient ID (SSR-safe + multiple instance) ---------------- */

function useGradId(prefix: string): string {
  const safe = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return `taru-${prefix}-${safe}`;
}

/* ---------------- Svg wrapper ---------------- */

interface SvgProps {
  children: ReactNode;
  className?: string;
}

/**
 * Tanpa class `.bot` permanen agar tidak dobel drop-shadow pada elemen depan
 * maupun memunculkan bayangan gelap pada elemen belakang (`.bot-back` / `.bit`).
 */
function Svg({ children, className }: SvgProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      className={`h-full w-full ${className ?? ''}`.trim()}
      preserveAspectRatio="xMidYMid meet"
    >
      {children}
    </svg>
  );
}

/* ---------------- Gradient def ---------------- */

function BallGradient({ id, from, to }: { id: string; from: string; to: string }) {
  return (
    <defs>
      <radialGradient id={id} cx=".35" cy=".3" r=".8">
        <stop stopColor={from} />
        <stop offset="1" stopColor={to} />
      </radialGradient>
    </defs>
  );
}

/* ---------------- Shared prop type ---------------- */

type BotProps = { className?: string };

/* ---------------- Botanical primitives ---------------- */

const Cherry = memo(function Cherry({ className }: BotProps) {
  const id = useGradId('ch');
  return (
    <Svg className={className}>
      <BallGradient id={id} from="#E0694F" to="#6E1712" />
      <path
        d="M50 40Q52 14 70 8"
        fill="none"
        stroke="#56602C"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="36" cy="62" r="27" fill={`url(#${id})`} />
      <circle cx="68" cy="55" r="22" fill={`url(#${id})`} />
      <ellipse cx="28" cy="50" rx="6" ry="4" fill="#fff" opacity=".5" />
    </Svg>
  );
});

const Bean = memo(function Bean({ className }: BotProps) {
  const id = useGradId('bn');
  return (
    <Svg className={className}>
      <BallGradient id={id} from="#8A5533" to="#2A140A" />
      <ellipse cx="50" cy="50" rx="30" ry="42" fill={`url(#${id})`} />
      <path
        d="M52 11C30 38 72 62 46 89"
        fill="none"
        stroke="#1C0C05"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </Svg>
  );
});

const Drop = memo(function Drop({ className }: BotProps) {
  const id = useGradId('dr');
  return (
    <Svg className={className}>
      <BallGradient id={id} from="#F5B865" to="#8F3F10" />
      <path
        d="M50 6C62 34 80 48 80 66a30 30 0 0 1-60 0C20 48 38 34 50 6Z"
        fill={`url(#${id})`}
        opacity=".92"
      />
      <ellipse cx="38" cy="64" rx="6" ry="12" fill="#fff" opacity=".45" />
    </Svg>
  );
});

const Leaf = memo(function Leaf({ className }: BotProps) {
  return (
    <Svg className={className}>
      <path d="M6 94C20 50 52 18 96 4C82 48 52 80 6 94Z" fill="#2F6B3A" opacity=".88" />
      <path d="M6 94C36 62 64 34 96 4C70 22 30 52 6 94Z" fill="#6B9E45" opacity=".85" />
      <path d="M6 94L94 6" stroke="#CFE3A8" strokeWidth="1.2" />
    </Svg>
  );
});

const Lime = memo(function Lime({ className }: BotProps) {
  return (
    <Svg className={className}>
      <circle cx="50" cy="50" r="46" fill="#5E8A1C" />
      <circle cx="50" cy="50" r="40" fill="#EEF3C8" />
      {ANGLES.map((a) => (
        <path
          key={a}
          d="M50 46L37 17Q50 10 63 17Z"
          fill="#A9CB45"
          transform={`rotate(${a} 50 50)`}
        />
      ))}
    </Svg>
  );
});

const Bubble = memo(function Bubble({ className }: BotProps) {
  return (
    <Svg className={className}>
      <circle
        cx="50"
        cy="50"
        r="34"
        fill="#fff"
        opacity=".3"
        stroke="#4E7A55"
        strokeWidth="1.5"
      />
      <circle cx="39" cy="38" r="7" fill="#fff" />
    </Svg>
  );
});

const Ginger = memo(function Ginger({ className }: BotProps) {
  const id = useGradId('gg');
  return (
    <Svg className={className}>
      <BallGradient id={id} from="#F6D79A" to="#D58B4C" />
      <path d="M18 30Q40 4 70 16Q98 34 86 66Q70 96 36 86Q4 68 18 30Z" fill="#A8432A" />
      <path
        d="M24 34Q42 12 67 23Q90 38 80 63Q66 87 39 79Q13 64 24 34Z"
        fill={`url(#${id})`}
      />
      <ellipse cx="52" cy="50" rx="17" ry="15" fill="none" stroke="#B86A38" strokeWidth="1.5" />
    </Svg>
  );
});

const Cinnamon = memo(function Cinnamon({ className }: BotProps) {
  return (
    <Svg className={className}>
      <g transform="rotate(-28 50 50)">
        <rect x="6" y="36" width="82" height="28" rx="6" fill="#8A3F1E" />
        <path d="M10 43H82M10 55H80" stroke="#B56535" strokeWidth="3" />
        <ellipse cx="88" cy="50" rx="8" ry="14" fill="#C27C48" />
        <path
          d="M89 44a5 7 0 1 0 1 11a2 3 0 1 0-1-6"
          fill="none"
          stroke="#5B2510"
          strokeWidth="2"
        />
      </g>
    </Svg>
  );
});

const Anise = memo(function Anise({ className }: BotProps) {
  return (
    <Svg className={className}>
      {ANGLES.map((a) => (
        <g key={a} transform={`rotate(${a} 50 50)`}>
          <path d="M50 50Q36 30 50 4Q64 30 50 50Z" fill="#6B2A17" />
          <circle cx="50" cy="27" r="4" fill="#C7854A" />
        </g>
      ))}
    </Svg>
  );
});

/* ---------------- Registry ---------------- */

type BotanicalComponent = ComponentType<BotProps>;

const BOTANICAL_COMPONENTS: Record<Variant['id'], readonly BotanicalComponent[]> = {
  kala: [Cherry, Bean, Drop, Bean],
  rimba: [Leaf, Lime, Bubble, Leaf],
  bara: [Ginger, Cinnamon, Anise, Bubble],
};

export function countBotanicals(id: Variant['id']): number {
  return BOTANICAL_COMPONENTS[id]?.length ?? 0;
}

/* ---------------- Render API ---------------- */

export interface BotanicalOptions {
  className?: string;
  label?: string;
}

export function renderBotanical(
  id: Variant['id'],
  index: number,
  opts?: BotanicalOptions,
): ReactElement | null {
  const list = BOTANICAL_COMPONENTS[id];
  if (!list || list.length === 0) return null;

  const len = list.length;
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
  const Comp = list[((safe % len) + len) % len];
  if (!Comp) return null;

  if (opts?.label) {
    return (
      <span
        role="img"
        aria-label={opts.label}
        className="inline-block h-full w-full"
      >
        <Comp className={opts.className} />
      </span>
    );
  }

  return <Comp className={opts?.className} />;
}

/* ---------------- Backward compat ---------------- */

/**
 * @deprecated Prefer `renderBotanical()` untuk instance baru.
 */
export const botanicals: Record<Variant['id'], ReactElement[]> = {
  kala: [
    <Cherry key="ch" />,
    <Bean key="bn1" />,
    <Drop key="dr" />,
    <Bean key="bn2" />,
  ],
  rimba: [
    <Leaf key="lf1" />,
    <Lime key="lm" />,
    <Bubble key="bb" />,
    <Leaf key="lf2" />,
  ],
  bara: [
    <Ginger key="gg" />,
    <Cinnamon key="cn" />,
    <Anise key="an" />,
    <Bubble key="bb2" />,
  ],
};
