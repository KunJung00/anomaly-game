import { describe, expect, it } from 'vitest';
import { DOOR_CLOSE_SECONDS, DOOR_OPEN_SECONDS, ElevatorDoor } from '../../src/hospital/elevator/ElevatorDoor';

describe('ElevatorDoor', () => {
  it('starts closed and blocking', () => {
    const d = new ElevatorDoor();
    expect(d.state).toBe('closed');
    expect(d.blocking).toBe(true);
  });

  it('opens in 2 seconds and stops blocking part way', () => {
    const d = new ElevatorDoor();
    d.open();
    d.update(DOOR_OPEN_SECONDS * 0.7);
    expect(d.state).toBe('opening');
    expect(d.blocking).toBe(false);
    d.update(DOOR_OPEN_SECONDS * 0.4);
    expect(d.state).toBe('open');
    expect(d.amount).toBe(1);
  });

  it('closes in 1.5 seconds', () => {
    const d = new ElevatorDoor();
    d.reset('open');
    d.close();
    d.update(DOOR_CLOSE_SECONDS * 0.5);
    expect(d.state).toBe('closing');
    d.update(DOOR_CLOSE_SECONDS);
    expect(d.state).toBe('closed');
    expect(d.amount).toBe(0);
  });

  it('can reverse while moving', () => {
    const d = new ElevatorDoor();
    d.open();
    d.update(1);
    d.close();
    expect(d.state).toBe('closing');
    d.open();
    expect(d.state).toBe('opening');
  });

  it('ignores open when already open and close when already closed', () => {
    const d = new ElevatorDoor();
    d.close();
    expect(d.state).toBe('closed');
    d.reset('open');
    d.open();
    expect(d.state).toBe('open');
  });
});
