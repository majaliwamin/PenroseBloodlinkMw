export default function Logo({ size=54 }: {size?: number}) {
  // Silver Penrose triangle containing a red blood drop with a white medical plus.
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-label="Penrose BloodlinkMw logo" role="img">
      <defs>
        <linearGradient id="silverA" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f3f4f6"/>
          <stop offset="45%" stopColor="#bfc5ce"/>
          <stop offset="100%" stopColor="#8f98a6"/>
        </linearGradient>
        <linearGradient id="silverB" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e5e7eb"/>
          <stop offset="50%" stopColor="#aeb7c4"/>
          <stop offset="100%" stopColor="#7e8898"/>
        </linearGradient>
        <linearGradient id="silverC" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#d7dbe2"/>
          <stop offset="50%" stopColor="#a3acb9"/>
          <stop offset="100%" stopColor="#8a93a2"/>
        </linearGradient>
        <filter id="logoShadow" x="-10%" y="-10%" width="130%" height="140%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.8" floodColor="#000" floodOpacity="0.25"/>
        </filter>
      </defs>
      <g filter="url(#logoShadow)">
        {/* Penrose triangle - three bars forming an impossible triangle */}
        <polygon points="60,10 108,95 90,95 60,42 30,95 12,95" fill="url(#silverA)" />
        <polygon points="108,95 18,95 27,79 90,79 60,26 69,10" fill="url(#silverB)" opacity="0.96"/>
        <polygon points="18,95 60,20 69,36 39,86 99,86 108,95" fill="none" />
        {/* Facets to suggest Penrose/impossible triangle */}
        <path d="M60 12 L106 93 L88 93 L60 44 Z" fill="url(#silverA)" />
        <path d="M106 93 L20 93 L29 78 L84 78 Z" fill="url(#silverB)" />
        <path d="M20 93 L60 24 L51 39 L29 78 Z" fill="url(#silverC)" />
        {/* Inner triangle void */}
        <polygon points="60,44 84,78 36,78" fill="#2b335a" opacity="0.18"/>
      </g>
      {/* Red blood drop */}
      <g>
        <path d="M60 46 C60 46 74 64 74 73 C74 81.284 67.732 88 60 88 C52.268 88 46 81.284 46 73 C46 64 60 46 60 46 Z" fill="#E11D2E"/>
        <path d="M57 54 C55 60 51 67 51 73 C51 76 52.2 78.8 54.2 80.8" fill="none" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" opacity="0.7"/>
        {/* White medical plus */}
        <rect x="56.8" y="63" width="6.4" height="18" rx="1.2" fill="#FFFFFF"/>
        <rect x="51" y="68.8" width="18" height="6.4" rx="1.2" fill="#FFFFFF"/>
      </g>
    </svg>
  );
}
