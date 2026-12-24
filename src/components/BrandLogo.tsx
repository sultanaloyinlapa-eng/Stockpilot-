import React from 'react';

export function BrandMark({
  size = 36,
  className = ''
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="15" fill="#16A34A" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="12.5" stroke="#22C55E" strokeOpacity="0.45" strokeWidth="1.5" />
      {/* Isometric carton / stock ledger emblem */}
      <path
        d="M32 13L49 22.5V41.5L32 51L15 41.5V22.5L32 13Z"
        fill="#0F172A"
        fillOpacity="0.18"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d="M15 22.5L32 32L49 22.5"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 32V51"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Verified stock tick accent */}
      <circle cx="48" cy="17" r="7" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.2" />
      <path
        d="M44.8 17.1L47 19.3L51.4 14.9"
        stroke="#4ADE80"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function BrandLogo({
  size = 'md',
  subtitle,
  dark = false
}: {
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  dark?: boolean;
}) {
  const iconPx = size === 'sm' ? 30 : size === 'lg' ? 40 : 34;
  const textCls =
    size === 'sm'
      ? 'text-sm font-extrabold tracking-tight'
      : size === 'lg'
      ? 'text-xl font-extrabold tracking-tight'
      : 'text-base sm:text-lg font-extrabold tracking-tight';

  return (
    <div className="inline-flex items-center gap-2.5 min-w-0">
      <BrandMark size={iconPx} className="shrink-0 shadow-xs rounded-xl" />
      <div className="min-w-0">
        <p className={`${textCls} leading-none whitespace-nowrap`}>
          <span className={dark ? 'text-white' : 'text-slate-900'}>SM-</span>
          <span className={dark ? 'text-emerald-400' : 'text-emerald-600'}>STOCKS</span>
        </p>
        {subtitle && (
          <p className={`text-[11px] truncate mt-0.5 ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
