import type { ReactNode } from 'react';

const PATHS: Record<string, ReactNode> = {
  home: (<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></>),
  drop: <path d="M12 3c3.5 4.4 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.6 6-11Z" />,
  dropFilled: <path d="M12 3c3.5 4.4 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.6 6-11Z" fill="currentColor" stroke="none" />,
  sun: (<><circle cx="12" cy="12" r="3.4" /><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8" /></>),
  moon: <path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.7 8.7 0 1 0 20.5 15.2Z" />,
  sunFilled: (<><circle cx="12" cy="12" r="3.6" fill="currentColor" /><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8" /></>),
  clipboard: (<><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9.5 4V3h5v1" /><path d="M9 10h6M9 14h6M9 18h4" /></>),
  drone: (<><circle cx="12" cy="12" r="2.4" /><path d="M9.6 9.6 5.4 5.4M14.4 9.6 18.6 5.4M9.6 14.4 5.4 18.6M14.4 14.4 18.6 18.6" /><circle cx="4.2" cy="4.2" r="2" /><circle cx="19.8" cy="4.2" r="2" /><circle cx="4.2" cy="19.8" r="2" /><circle cx="19.8" cy="19.8" r="2" /></>),
  droneFilled: (<><circle cx="12" cy="12" r="3" fill="currentColor" /><path d="M9.8 9.8 5.6 5.6M14.2 9.8 18.4 5.6M9.8 14.2 5.6 18.4M14.2 14.2 18.4 18.4" /><circle cx="4.4" cy="4.4" r="2.3" fill="currentColor" /><circle cx="19.6" cy="4.4" r="2.3" fill="currentColor" /><circle cx="4.4" cy="19.6" r="2.3" fill="currentColor" /><circle cx="19.6" cy="19.6" r="2.3" fill="currentColor" /></>),
  pin: (<><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" /><circle cx="12" cy="10" r="2.4" /></>),
  thermometer: (<><path d="M10 14.3V5a2 2 0 1 1 4 0v9.3a4 4 0 1 1-4 0Z" /><path d="M12 11v6.2" /></>),
  hospital: (<><path d="M4 21V8.5L12 4l8 4.5V21" /><path d="M2.5 21h19" /><path d="M12 9.5v5.5M9.2 12.2h5.6" /></>),
  wrench: <path d="M14.5 6a5.6 5.6 0 0 0-7.2 7.2L3 17.5a2.5 2.5 0 0 0 3.5 3.5l4.3-4.3A5.6 5.6 0 0 0 18 9.5l-3.5 3.5-3.5-3.5L14.5 6Z" />,
  gear: (<><circle cx="12" cy="12" r="3.1" /><path d="M12 2.6v2.7M12 18.7v2.7M2.6 12h2.7M18.7 12h2.7M5.4 5.4l1.9 1.9M16.7 16.7l1.9 1.9M5.4 18.6l1.9-1.9M16.7 7.3l1.9-1.9" /></>),
  sparkles: (<><path d="M12 3l1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3Z" /><path d="M19 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" /><path d="M5 15l.6 1.5L7 17l-1.4.5L5 19l-.6-1.5L3 17l1.4-.5L5 15Z" /></>),
  bars: (<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  bell: (<><path d="M6 16v-5a6 6 0 1 1 12 0v5l1.6 2.2H4.4L6 16Z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>),
  calendar: (<><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>),
  chevronRight: <path d="M9 5.5 15.5 12 9 18.5" />,
  chevronDown: <path d="M5.5 9 12 15.5 18.5 9" />,
  search: (<><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  download: (<><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M4.5 19.5h15" /></>),
  warning: (<><path d="M12 3.5 22 20.5H2L12 3.5Z" /><path d="M12 10v4.5" /><circle cx="12" cy="17.3" r="0.4" fill="currentColor" /></>),
  info: (<><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5" /><circle cx="12" cy="7.8" r="0.4" fill="currentColor" /></>),
  checkCircle: (<><circle cx="12" cy="12" r="9" /><path d="m8.2 12.3 2.6 2.6 5-5.2" /></>),
  alertCircle: (<><circle cx="12" cy="12" r="9" /><path d="M12 7.5V13" /><circle cx="12" cy="16.4" r="0.4" fill="currentColor" /></>),
  refresh: (<><path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3" /><path d="M18 3.5v3.6h-3.6M6 20.5v-3.6h3.6" /></>),
  lock: (<><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>),
  logout: (<><path d="M14 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14" /><path d="M10.5 12h10M17 8.5l3.5 3.5L17 15.5" /></>),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  arrowRight: <path d="M4.5 12h15M13.5 6l6 6-6 6" />,
  plane: <path d="M21 12 3 5.5l4 6.5-4 6.5L21 12Z" />,
  battery: (<><rect x="2.5" y="8" width="17" height="8" rx="2" /><path d="M22 11v2" /><rect x="5" y="10.5" width="6" height="3" rx="0.6" fill="currentColor" stroke="none" /></>),
  shield: (<><path d="M12 3 4.5 6v6c0 4.4 3.1 7.6 7.5 9 4.4-1.4 7.5-4.6 7.5-9V6L12 3Z" /><path d="m8.8 12 2.3 2.3 4.2-4.3" /></>),
  clock: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5.3l3.2 2" /></>),
  eye: (<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></>),
  send: <path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z" />,
  user: (<><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1.2-3.8 4-5.5 7.5-5.5s6.3 1.7 7.5 5.5" /></>),
  route: (<><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H13a3.5 3.5 0 0 0 0-7h-2a3.5 3.5 0 0 1 0-7h4.5" /></>),
  logout2: <path d="M6 4h8v16H6" />,
  play: <path d="M7 4.5v15l12-7.5-12-7.5Z" />,
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className, strokeWidth = 1.8 }: { name: string; size?: number; className?: string; strokeWidth?: number }) {
  const node = PATHS[name] ?? PATHS.info;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {node}
    </svg>
  );
}
