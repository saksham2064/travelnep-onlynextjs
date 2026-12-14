'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mountain } from 'lucide-react';
import { safeImageUrl } from '../data/nepalData.ts';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  label?: string;
  sublabel?: string;
  tone?: 'alpine' | 'valley' | 'terai' | 'arid' | 'tea';
  loading?: 'eager' | 'lazy';
}

const TONE_PALETTES: Record<NonNullable<SafeImageProps['tone']>, { bg: string; stroke: string; accent: string }> = {
  alpine: { bg: 'from-slate-800 via-slate-700 to-teal-900', stroke: '#cbd5e1', accent: 'text-slate-100' },
  valley: { bg: 'from-stone-800 via-slate-800 to-red-950', stroke: '#e2e8f0', accent: 'text-stone-100' },
  terai: { bg: 'from-teal-900 via-emerald-900 to-slate-800', stroke: '#ccfbf1', accent: 'text-teal-50' },
  arid: { bg: 'from-amber-950 via-stone-800 to-slate-900', stroke: '#fde68a', accent: 'text-amber-50' },
  tea: { bg: 'from-emerald-950 via-teal-900 to-slate-800', stroke: '#d1fae5', accent: 'text-emerald-50' },
};

export function pickToneForClimate(climate?: string, category?: string): NonNullable<SafeImageProps['tone']> {
  const c = `${climate || ''} ${category || ''}`.toLowerCase();
  if (c.includes('tea')) return 'tea';
  if (c.includes('arid') || c.includes('mustang')) return 'arid';
  if (c.includes('subtropical') || c.includes('wildlife') || c.includes('spiritual')) return 'terai';
  if (c.includes('alpine') || c.includes('cold') || c.includes('lake') || c.includes('trek')) return 'alpine';
  return 'valley';
}

/**
 * Resilient image component supporting Cloudinary URLs and local assets.
 * Renders a curated Himalayan topographic contour editorial plate whenever
 * a destination/business has no uploaded image or fails to load.
 */
export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  label,
  sublabel,
  tone = 'alpine',
  loading = 'lazy',
}) => {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const validSrc = safeImageUrl(src);
  const safeAlt = (alt || label || 'Nepal Companion image').trim();

  useEffect(() => {
    setFailed(false);
  }, [validSrc]);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0 && validSrc && !failed) {
      setFailed(true);
    }
  }, [validSrc, failed]);

  if (validSrc && !failed) {
    return (
      <img
        ref={imgRef}
        src={validSrc}
        alt={safeAlt}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  const pal = TONE_PALETTES[tone];
  return (
    <span
      role="img"
      aria-label={alt}
      className={`relative overflow-hidden bg-gradient-to-br ${pal.bg} flex flex-col justify-between p-5 select-none ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 400 260"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
      >
        <path
          d="M-20 220 L80 120 L150 175 L235 80 L320 165 L420 105 L420 280 L-20 280 Z"
          fill="none"
          stroke={pal.stroke}
          strokeWidth="1.2"
        />
        <path
          d="M-20 245 L95 148 L165 198 L250 112 L335 188 L420 135"
          fill="none"
          stroke={pal.stroke}
          strokeWidth="0.9"
          strokeDasharray="4 4"
        />
        <path
          d="M-20 190 Q100 130 200 155 T420 120"
          fill="none"
          stroke={pal.stroke}
          strokeWidth="0.7"
        />
        <path
          d="M-20 160 Q110 95 215 125 T420 90"
          fill="none"
          stroke={pal.stroke}
          strokeWidth="0.5"
        />
        <circle cx="318" cy="56" r="18" fill="none" stroke={pal.stroke} strokeWidth="0.9" />
      </svg>

      <span className="relative z-10 flex items-center gap-2 text-xs text-white/75 font-mono-num">
        <Mountain className="w-3.5 h-3.5 shrink-0" />
        <span>{sublabel || 'Topographic Plate'}</span>
      </span>

      <span className="relative z-10 block">
        <span className={`block font-display text-lg font-semibold leading-snug ${pal.accent}`}>
          {label || alt}
        </span>
      </span>
    </span>
  );
};
