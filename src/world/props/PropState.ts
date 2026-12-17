import type { FaceContent } from './FaceContent';

/**
 * A change an anomaly makes to a prop. Every field is optional; the "normal"
 * state of a prop is derived from its placement, so restoring never depends on
 * remembering what an anomaly changed.
 */
export interface PropStatePatch {
  /** false hides the prop and disables its collider. */
  visible?: boolean;
  /** Radians added to the prop's home yaw. */
  yawOffset?: number;
  /** Name of an alternative body defined in the PropType `variants`; 'default' = normal body. */
  variant?: string;
  /** New content per face index. */
  faces?: Readonly<Record<number, FaceContent>>;
}
