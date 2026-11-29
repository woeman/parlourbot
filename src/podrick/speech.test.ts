import { describe, expect, it } from 'vitest';
import { say, hush, speechStore } from './speech';

describe('speech: sticky lesson bubbles', () => {
  it('a lesson bubble survives a plain hush and ordinary chatter', () => {
    say('Lesson 1', 'teach', { sticky: true, timeoutMs: 0, gesture: 'point', aimAt: '#x' });
    hush();
    say('Chatter', 'idle');
    expect(speechStore.get()?.text).toBe('Lesson 1');
    expect(speechStore.get()?.gesture).toBe('point');
    expect(speechStore.get()?.aimAt).toBe('#x');
  });
  it('another lesson bubble replaces it, and a forced hush clears it', () => {
    say('Lesson 2', 'teach', { sticky: true, timeoutMs: 0 });
    expect(speechStore.get()?.text).toBe('Lesson 2');
    hush({ force: true });
    expect(speechStore.get()).toBeNull();
    say('Chatter', 'idle', { timeoutMs: 0 });
    expect(speechStore.get()?.text).toBe('Chatter');
    hush();
    expect(speechStore.get()).toBeNull();
  });
});

describe('dockUses3D: the 3D tutor only in lessons and the tour', () => {
  it('uses 3D for lesson and tour bubbles (sticky) only', async () => {
    const { dockUses3D } = await import('./speech');
    expect(dockUses3D({ sticky: true })).toBe(true);
    expect(dockUses3D({ sticky: false })).toBe(false);
    expect(dockUses3D({})).toBe(false);
    expect(dockUses3D(null)).toBe(false);
  });
  it('ordinary speech (hints, chatter, results) is not sticky, so it stays 2D', async () => {
    const { dockUses3D } = await import('./speech');
    say('A hint.', 'magnify');
    expect(dockUses3D(speechStore.get())).toBe(false);
    say('Lesson', 'teach', { sticky: true, timeoutMs: 0 });
    expect(dockUses3D(speechStore.get())).toBe(true);
    hush({ force: true });
  });
});
