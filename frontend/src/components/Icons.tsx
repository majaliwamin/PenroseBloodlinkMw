type P = { size?: number };
const S = ({ size = 18, children }: { size?: number; children: any }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const Icons = {
  dashboard: (p: P = {}) => <S size={p.size}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></S>,
  inventory: (p: P = {}) => <S size={p.size}><path d="M12 2l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V5l7-3z" /><path d="M9 12l2 2 4-5" /></S>,
  requests: (p: P = {}) => <S size={p.size}><path d="M14 2H7a2 2 0 00-2 2v16a2 2 0 002 2h10a2 2 0 002-2V7z" /><path d="M14 2v5h5" /><path d="M9 13h6M9 17h4" /></S>,
  missions: (p: P = {}) => <S size={p.size}><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4 20-7z" /></S>,
  tracking: (p: P = {}) => <S size={p.size}><circle cx="12" cy="12" r="8" /><path d="M3 12h18" /><path d="M12 3a14 14 0 000 18 14 14 0 000-18z" /></S>,
  coldchain: (p: P = {}) => <S size={p.size}><path d="M14 14.76V5a2 2 0 10-4 0v9.76a4 4 0 104 0z" /><path d="M10 8h4" /></S>,
  hospitals: (p: P = {}) => <S size={p.size}><path d="M3 21h18" /><path d="M6 21V7l6-4 6 4v14" /><path d="M9 21v-6h6v6" /><path d="M10 10h4M12 8v4" /></S>,
  aircraft: (p: P = {}) => <S size={p.size}><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" /></S>,
  ai: (p: P = {}) => <S size={p.size}><path d="M12 2a4 4 0 014 4c0 1.5-.8 2.8-2 3.5V11h2a3 3 0 013 3v1h-2v-1a1 1 0 00-1-1h-2v2h-4v-2H8a1 1 0 00-1 1v1H5v-1a3 3 0 013-3h2V9.5A4 4 0 0112 2z" /><path d="M9 18h6v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></S>,
  reports: (p: P = {}) => <S size={p.size}><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20v-11" /></S>,
  admin: (p: P = {}) => <S size={p.size}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1 1 0 00.2 1.8l.1.1a2 2 0 01-2.8 2.8l-.1-.1a1 1 0 00-1.8.2 1 1 0 00-.3.7V21a2 2 0 01-4 0v-.1a1 1 0 00-1.8-.2 1 1 0 00-1.8.2l-.1.1a2 2 0 01-2.8-2.8l.1-.1a1 1 0 00-.2-1.8 1 1 0 00-.7-.3H3a2 2 0 010-4h.1a1 1 0 00.2-1.8l-.1-.1a2 2 0 012.8-2.8l.1.1a1 1 0 001.8-.2 1 1 0 00.3-.7V3a2 2 0 014 0v.1a1 1 0 001.8.2 1 1 0 001.8-.2l.1-.1a2 2 0 012.8 2.8l-.1.1a1 1 0 00.2 1.8 1 1 0 00.7.3H21a2 2 0 010 4h-.1a1 1 0 00-.7.3z" /></S>,
  bell: (p: P = {}) => <S size={p.size}><path d="M18 8A6 6 0 006 8c0 7-3 7-3 7h18s-3 0-3-7" /><path d="M13.7 21a2 2 0 01-3.4 0" /></S>,
  drop: (p: P = {}) => <S size={p.size}><path d="M12 2s7 7.2 7 12a7 7 0 11-14 0c0-4.8 7-12 7-12z" /></S>,
  drone: (p: P = {}) => <S size={p.size}><circle cx="12" cy="12" r="2" /><path d="M12 10V6M12 14v4M10 12H6M14 12h4" /><path d="M5 7l2 2M17 7l-2 2M5 17l2-2M17 17l-2-2" /></S>,
  check: (p: P = {}) => <S size={p.size}><path d="M20 6L9 17l-5-5" /></S>,
  clock: (p: P = {}) => <S size={p.size}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></S>,
  warning: (p: P = {}) => <S size={p.size}><path d="M10.3 3.9l-8 14A2 2 0 004 21h16a2 2 0 001.7-3.1l-8-14a2 2 0 00-3.4 0z" /><path d="M12 9v4M12 17h.01" /></S>,
  info: (p: P = {}) => <S size={p.size}><circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" /></S>,
  logout: (p: P = {}) => <S size={p.size}><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></S>,
  menu: (p: P = {}) => <S size={p.size}><path d="M4 7h16M4 12h16M4 17h16" /></S>,
  close: (p: P = {}) => <S size={p.size}><path d="M6 6l12 12M18 6 6 18" /></S>,
  back: (p: P = {}) => <S size={p.size}><path d="M15 18l-6-6 6-6" /><path d="M9 12h10" /></S>,
};
