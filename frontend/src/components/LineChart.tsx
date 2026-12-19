import { useId } from 'react';
import { clockTime } from '../lib/format';

export interface ChartPoint {
  at: string;
  temp_c: number | null;
  connected?: boolean;
}

interface LineChartProps {
  points: ChartPoint[];
  domain: [number, number];
  ticks: number[];
  color: string;
  height?: number;
  showArea?: boolean;
}

/** Compact temperature line chart with area fill, modelled on the Cold-Chain Status cards. */
export function LineChart({ points, domain, ticks, color, height = 96, showArea = true }: LineChartProps) {
  const gradId = useId().replace(/:/g, '');
  const W = 220;
  const H = 96;
  const left = 30;
  const right = 212;
  const top = 8;
  const bottom = 74;
  const [d0, d1] = domain;
  const span = d1 - d0 || 1;

  const connected = points.filter((p) => p.temp_c !== null && p.temp_c !== undefined && p.connected !== false) as { at: string; temp_c: number }[];
  const all = points;
  const n = all.length;

  const xAt = (i: number) => (n <= 1 ? (left + right) / 2 : left + (i / (n - 1)) * (right - left));
  const yAt = (v: number) => top + (1 - (v - d0) / span) * (bottom - top);

  const segments: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] = [];
  all.forEach((p, i) => {
    if (p.temp_c !== null && p.temp_c !== undefined && p.connected !== false) {
      current.push({ x: xAt(i), y: yAt(p.temp_c) });
    } else if (current.length) {
      segments.push(current);
      current = [];
    }
  });
  if (current.length) segments.push(current);

  const line = (seg: { x: number; y: number }[]) => seg.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = (seg: { x: number; y: number }[]) =>
    seg.length > 1 ? `${line(seg)} L${seg[seg.length - 1].x.toFixed(1)} ${bottom} L${seg[0].x.toFixed(1)} ${bottom} Z` : '';

  const labelIdx = n <= 1 ? [0] : [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1];

  return (
    <svg className="linechart" viewBox={`0 0 ${W} ${H}`} style={{ height, width: '100%' }} role="img" aria-label="Temperature history chart">
      <defs>
        <linearGradient id={`fill-${gradId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={right} y1={yAt(t)} y2={yAt(t)} stroke="#e3e8ef" strokeWidth="1" />
          <text x={left - 7} y={yAt(t) + 3} textAnchor="end" fontSize="9.5" fill="#8590a2">{t}</text>
        </g>
      ))}
      {segments.map((seg, i) => (
        <g key={i}>
          {showArea && seg.length > 1 && <path d={area(seg)} fill={`url(#fill-${gradId})`} />}
          {seg.length > 1 && <path d={line(seg)} fill="none" stroke={color} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />}
          {seg.map((p, j) => <circle key={j} cx={p.x} cy={p.y} r="2.3" fill={color} stroke="#fff" strokeWidth="1" />)}
        </g>
      ))}
      {n === 0 && (
        <text x={(left + right) / 2} y={(top + bottom) / 2} textAnchor="middle" fontSize="10" fill="#8590a2">No readings</text>
      )}
      {labelIdx.map((i) => (
        <text key={i} x={xAt(i)} y={91} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="9.5" fill="#8590a2">
          {clockTime(all[i]?.at)}
        </text>
      ))}
      {connected.length === 0 && n > 0 && (
        <text x={(left + right) / 2} y={top + 12} textAnchor="middle" fontSize="10" fill="#c0392b">Sensor not reporting</text>
      )}
    </svg>
  );
}
