/** Content drawn on the flat face of a prop (sign, clock, poster, screen...). */
export type FaceContent =
  | { kind: 'sign'; lines: readonly string[]; bg: string; fg: string; arrow?: 'left' | 'right' | 'up' | 'down' }
  | { kind: 'clock'; hour: number; minute: number }
  | { kind: 'poster'; variant: 0 | 1 | 2 | 3 }
  | { kind: 'screen'; lines: readonly string[]; tone: 'green' | 'amber' | 'blue' }
  | { kind: 'priceBoard'; rows: ReadonlyArray<readonly [string, string]> }
  | { kind: 'warning'; text: string }
  | { kind: 'mirror'; variant?: 0 | 1 }
  | { kind: 'floorPattern'; variant: 0 | 1 };
