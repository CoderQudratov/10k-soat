'use client';

import React from 'react';
import type { ValorCrestId } from '@10k-soat/domain';

interface CrestPalette {
  bg1: string;
  bg2: string;
  stroke: string;
  core: string;
  glow: string;
}

const CREST_PALETTES: Record<ValorCrestId, CrestPalette> = {
  spark: {
    bg1: '#EAF5ED',
    bg2: '#C8E6CE',
    stroke: '#3D8252',
    core: '#4F9A66',
    glow: '#7BC38F',
  },
  'iron-shield': {
    bg1: '#27313E',
    bg2: '#161B22',
    stroke: '#7BC38F',
    core: '#4F9A66',
    glow: '#A7D7B4',
  },
  'arc-core': {
    bg1: '#0E2433',
    bg2: '#07131C',
    stroke: '#38BDF8',
    core: '#7DD3FC',
    glow: '#E0F2FE',
  },
  'forge-helm': {
    bg1: '#5C1B1B',
    bg2: '#2B0B0B',
    stroke: '#F59E0B',
    core: '#FCD34D',
    glow: '#FEF3C7',
  },
  'apex-wings': {
    bg1: '#1E293B',
    bg2: '#0F172A',
    stroke: '#34D399',
    core: '#A7F3D0',
    glow: '#ECFDF5',
  },
  'grandmaster-crown': {
    bg1: '#422006',
    bg2: '#1C0E02',
    stroke: '#FBBF24',
    core: '#FDE68A',
    glow: '#FFFBEB',
  },
};

const LOCKED_PALETTE: CrestPalette = {
  bg1: '#F1F5F9',
  bg2: '#E2E8F0',
  stroke: '#94A3B8',
  core: '#CBD5E1',
  glow: '#E2E8F0',
};

export function ValorCrest({
  crest,
  size = 48,
  unlocked = true,
  className = '',
}: {
  crest: ValorCrestId;
  size?: number;
  unlocked?: boolean;
  className?: string;
}) {
  const p = unlocked ? CREST_PALETTES[crest] : LOCKED_PALETTE;
  const gradId = `vc-web-${crest}-${unlocked ? 'on' : 'off'}-${size}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.bg1} />
          <stop offset="100%" stopColor={p.bg2} />
        </linearGradient>
      </defs>

      <polygon
        points="32,3 57,17 57,47 32,61 7,47 7,17"
        fill={`url(#${gradId})`}
        stroke={p.stroke}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {crest === 'spark' ? (
        <path
          d="M35 15L21 34h10l-2 15 14-19H33l2-15z"
          fill={p.core}
          stroke={p.glow}
          strokeWidth="1"
          strokeLinejoin="round"
        />
      ) : null}

      {crest === 'iron-shield' ? (
        <>
          <path
            d="M32 14L46 20v12c0 9-6 15-14 19-8-4-14-10-14-19V20l14-6z"
            fill="none"
            stroke={p.stroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path d="M32 22v20M23 30h18" stroke={p.glow} strokeWidth="3" strokeLinecap="round" />
        </>
      ) : null}

      {crest === 'arc-core' ? (
        <>
          <polygon
            points="32,16 47,42 17,42"
            fill="none"
            stroke={p.stroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="33" r="9" fill="none" stroke={p.core} strokeWidth="2.4" />
          <circle cx="32" cy="33" r="4.2" fill={p.glow} />
          <path d="M32 16v8M21 40l5-4M43 40l-5-4" stroke={p.stroke} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : null}

      {crest === 'forge-helm' ? (
        <>
          <path
            d="M21 17h22l4 13-3 14-12 6-12-6-3-14 4-13z"
            fill="none"
            stroke={p.stroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M21 29h8l3 3 3-3h8"
            fill="none"
            stroke={p.glow}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M26 39h12" stroke={p.core} strokeWidth="2.4" strokeLinecap="round" />
        </>
      ) : null}

      {crest === 'apex-wings' ? (
        <>
          <path
            d="M32 46L14 24l11 3 7-9 7 9 11-3-18 22z"
            fill="none"
            stroke={p.stroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <polygon points="32,22 39,33 32,42 25,33" fill={p.core} />
        </>
      ) : null}

      {crest === 'grandmaster-crown' ? (
        <>
          <path
            d="M15 41L18 22l9 9 5-13 5 13 9-9 3 19H15z"
            fill={p.core}
            stroke={p.stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M16 46h32" stroke={p.glow} strokeWidth="3" strokeLinecap="round" />
          <circle cx="32" cy="18" r="2.6" fill={p.glow} />
        </>
      ) : null}
    </svg>
  );
}
