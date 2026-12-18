/**
 * ElevatorDoor — the sliding door's state machine (pure, so it can be tested). Opening takes 2 seconds and closing
 * 1.5 seconds (LEVEL_DESIGN_MAP_002.md 5.5). `amount` runs from 0 (closed) to 1 (open).
 */
export type DoorState = 'closed' | 'opening' | 'open' | 'closing';

export const DOOR_OPEN_SECONDS = 2;
export const DOOR_CLOSE_SECONDS = 1.5;

export class ElevatorDoor {
  private current: DoorState = 'closed';
  private position = 0;

  get state(): DoorState {
    return this.current;
  }

  /** 0 = closed, 1 = fully open. */
  get amount(): number {
    return this.position;
  }

  /** The doorway is blocked while the doors are not open far enough to walk through. */
  get blocking(): boolean {
    return this.position < 0.6;
  }

  open(): void {
    if (this.current === 'closed' || this.current === 'closing') this.current = 'opening';
  }

  close(): void {
    if (this.current === 'open' || this.current === 'opening') this.current = 'closing';
  }

  /** Jump to a state without animating (a new round puts the elevator at its new place with the doors shut). */
  reset(state: 'closed' | 'open' = 'closed'): void {
    this.current = state;
    this.position = state === 'open' ? 1 : 0;
  }

  update(dt: number): void {
    if (this.current === 'opening') {
      this.position = Math.min(1, this.position + dt / DOOR_OPEN_SECONDS);
      if (this.position >= 1) this.current = 'open';
    } else if (this.current === 'closing') {
      this.position = Math.max(0, this.position - dt / DOOR_CLOSE_SECONDS);
      if (this.position <= 0) this.current = 'closed';
    }
  }
}
