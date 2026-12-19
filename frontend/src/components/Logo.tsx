interface LogoProps {
  size?: number;
  /** Prefix for SVG gradient ids so two logos on one page do not clash. */
  idPrefix?: string;
}

/** Penrose BloodlinkMw logo: silver Penrose triangle with a red blood drop and a white medical plus. */
export function Logo({ size = 96, idPrefix = 'lg' }: LogoProps) {
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label="Penrose BloodlinkMw logo">
      <defs>
        <linearGradient id={id('right')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7f9fb" /><stop offset="0.5" stopColor="#c3ccd5" /><stop offset="1" stopColor="#8b96a2" />
        </linearGradient>
        <linearGradient id={id('left')} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dfe5ea" /><stop offset="0.55" stopColor="#a3aeba" /><stop offset="1" stopColor="#68737f" />
        </linearGradient>
        <linearGradient id={id('bottom')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9edf1" /><stop offset="1" stopColor="#7e8a96" />
        </linearGradient>
        <linearGradient id={id('drop')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0525d" /><stop offset="1" stopColor="#b0142a" />
        </linearGradient>
        <filter id={id('shadow')} x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.4" floodColor="#05081c" floodOpacity="0.55" />
        </filter>
      </defs>
      <g filter={`url(#${id('shadow')})`}>
        <polygon points="8,100 30,88 90,88 112,100" fill={`url(#${id('bottom')})`} stroke="#4f5a66" strokeWidth="1.2" strokeLinejoin="round" />
        <polygon points="60,8 60,40 32,88 8,100" fill={`url(#${id('left')})`} stroke="#4f5a66" strokeWidth="1.2" strokeLinejoin="round" />
        <polygon points="60,8 112,100 88,88 60,40" fill={`url(#${id('right')})`} stroke="#4f5a66" strokeWidth="1.2" strokeLinejoin="round" />
        <polygon points="60,40 66,44 40,86 32,88" fill="#59636f" opacity="0.5" />
        <polygon points="60,40 54,46 82,86 88,88" fill="#ffffff" opacity="0.32" />
        <path d="M60 43 C60 43 75 62 75 72 A15 15 0 1 1 45 72 C45 62 60 43 60 43 Z" fill={`url(#${id('drop')})`} stroke="#8f0f20" strokeWidth="1" />
        <path d="M52 64 C50 67 48.5 70 48.6 73" stroke="#ff9aa1" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.65" />
        <rect x="52" y="70.7" width="16" height="4.6" rx="1.6" fill="#fff" />
        <rect x="57.7" y="65" width="4.6" height="16" rx="1.6" fill="#fff" />
      </g>
    </svg>
  );
}
