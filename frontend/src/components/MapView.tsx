import { useState } from 'react';
import { Icon } from './Icons';
import { statusLabel } from '../lib/format';

export interface MapSite {
  id: string;
  name: string;
  map_x: number;
  map_y: number;
}

export interface MapRoute {
  origin: MapSite;
  destination: MapSite;
  drone: { map_x: number; map_y: number };
}

interface MapViewProps {
  route: MapRoute | null;
  aircraftName?: string;
  aircraftCode?: string;
  status?: string;
  etaMin?: number;
  distanceKm?: number;
  compact?: boolean;
}

/**
 * Illustrative DEMO map: terrain backdrop + route curve + site markers + drone marker.
 * Coordinates are normalised map positions, not real geographic mapping.
 */
export function MapView({ route, aircraftName, aircraftCode, status, etaMin, distanceKm, compact }: MapViewProps) {
  const [zoom, setZoom] = useState(1);
  const o = route?.origin;
  const d = route?.destination;
  const dr = route?.drone;
  let controlX = 0;
  let controlY = 0;
  if (o && d) {
    const dx = d.map_x - o.map_x;
    const dy = d.map_y - o.map_y;
    controlX = o.map_x + dx / 2 + dy * 0.22;
    controlY = o.map_y + dy / 2 - dx * 0.22;
  }
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  const clampPos = (v: number) => Math.max(0.03, Math.min(0.97, v));

  return (
    <div className={`mapview${compact ? ' mapview-compact' : ''}`}>
      <div className="map-stage" style={{ transform: `scale(${zoom})` }}>
        <img className="map-bg" src="./map-terrain.svg" alt="" draggable={false} />
        <svg className="map-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {o && d && dr && (
            <>
              <path d={`M ${o.map_x * 100} ${o.map_y * 100} Q ${controlX * 100} ${controlY * 100} ${d.map_x * 100} ${d.map_y * 100}`}
                fill="none" stroke="#1e56b8" strokeOpacity="0.35" strokeWidth="8" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
              <path d={`M ${o.map_x * 100} ${o.map_y * 100} Q ${controlX * 100} ${controlY * 100} ${d.map_x * 100} ${d.map_y * 100}`}
                fill="none" stroke="#7ab6ff" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
            </>
          )}
        </svg>

        {o && (
          <div className="map-marker origin" style={{ left: pct(clampPos(o.map_x)), top: pct(clampPos(o.map_y)) }}>
            <span className="origin-dot" />
            <span className="map-label right">
              <strong>Blood Bank</strong>
              <em>(Blantyre)</em>
            </span>
          </div>
        )}
        {d && (
          <div className="map-marker dest" style={{ left: pct(clampPos(d.map_x)), top: pct(clampPos(d.map_y)) }}>
            <span className="dest-dot" />
            <span className="map-label right wrap">
              <strong>{d.name}</strong>
            </span>
          </div>
        )}
        {dr && (
          <div className="map-marker drone" style={{ left: pct(clampPos(dr.map_x)), top: pct(clampPos(dr.map_y)) }} title="DEMO drone position">
            <span className="drone-dot"><Icon name="droneFilled" size={22} strokeWidth={1.6} /></span>
          </div>
        )}
      </div>

      <div className="map-zoom">
        <button onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.4).toFixed(1)))} aria-label="Zoom in" disabled={zoom >= 2.2}><Icon name="plus" size={16} /></button>
        <button onClick={() => setZoom((z) => Math.max(1, +(z - 0.4).toFixed(1)))} aria-label="Zoom out" disabled={zoom <= 1}><Icon name="minus" size={16} /></button>
      </div>

      {route && aircraftCode ? (
        <div className="map-info">
          <div className="map-info-title"><Icon name="plane" size={14} /> {aircraftName ?? `Drone #${aircraftCode}`}</div>
          <div className="map-info-status"><span className="live-dot" /> {statusLabel(status ?? 'IN_FLIGHT')}</div>
          <div className="map-info-eta">ETA: {etaMin ?? '—'} min • {distanceKm ?? '—'} km</div>
        </div>
      ) : (
        <div className="map-info map-info-idle">
          <div className="map-info-title"><Icon name="info" size={14} /> No active flight</div>
          <div className="map-info-eta">DEMO simulation only</div>
        </div>
      )}
      <span className="map-credit">Illustrative DEMO map</span>
    </div>
  );
}
