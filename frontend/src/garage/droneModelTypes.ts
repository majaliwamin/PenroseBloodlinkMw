export type ViewMode = 'standard' | 'internal' | 'exploded' | 'section' | 'component' | 'maintenance';

export const VIEW_MODE_LABEL: Record<ViewMode, string> = {
  standard: 'Standard',
  internal: 'Internal (x-ray)',
  exploded: 'Exploded',
  section: 'Cross-section',
  component: 'Component',
  maintenance: 'Maintenance',
};

export interface CompartmentDisplay { text: string; ok?: boolean; label?: string }

export const ROTOR_RADIUS = 2.72;
export type ServiceAccess={avionics:boolean;battery:boolean;esc:boolean;C1Lid:boolean;C2Lid:boolean};
export const closedAccess=():ServiceAccess=>({avionics:false,battery:false,esc:false,C1Lid:false,C2Lid:false});
export const GROUND_Y = -1.478;

