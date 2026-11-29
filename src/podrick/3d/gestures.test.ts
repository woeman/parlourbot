import { describe, expect, it } from 'vitest';
import {
  CLIP_NAMES, GESTURES, MAX_TURN, ONE_SHOT, REST, aimFromOffset, aimYaw, easePose, gestureForPose, gesturePose,
  initialGesture, isWrongEvent, normClip, playGesture, poseFor, resolveClips, stepGesture, talkLayer, tickGesture, withTalk,
} from './gestures';

describe('gesturePose', () => {
  it('gives finite poses for every gesture over its whole run', () => {
    for (const g of GESTURES) for (let t = 0; t <= 2; t += 0.05) {
      const p = gesturePose(g, t, t + 3, { x: 0.7, y: -0.4 });
      for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(p.yaw)).toBeLessThanOrEqual(MAX_TURN + 0.1);
      expect(p.sy).toBeGreaterThan(0.85);
    }
  });
  it('one-shots end where they began (no snap when they hand back)', () => {
    for (const g of ['bow', 'wag', 'nod'] as const) {
      const end = gesturePose(g, ONE_SHOT[g], 5);
      expect(Math.abs(end.pitch)).toBeLessThan(1e-6);
      expect(Math.abs(end.roll)).toBeLessThan(1e-6);
    }
  });
  it('bows forward, and the bow is deepest in the middle', () => {
    expect(gesturePose('bow', ONE_SHOT.bow / 2, 0).pitch).toBeGreaterThan(0.4);
  });
  it('points by turning towards the target, never past the limit', () => {
    expect(gesturePose('point', 1, 0, { x: 1, y: 0 }).yaw).toBeGreaterThan(0.5);
    expect(gesturePose('point', 1, 0, { x: -1, y: 0 }).yaw).toBeLessThan(-0.5);
    expect(aimYaw({ x: 9, y: 0 })).toBeCloseTo(MAX_TURN);
  });
  it('tips up for targets above and forward for targets below', () => {
    expect(gesturePose('point', 1, 0, { x: 0, y: -1 }).pitch).toBeLessThan(gesturePose('point', 1, 0, { x: 0, y: 1 }).pitch);
  });
  it('wags side to side', () => {
    const ys = Array.from({ length: 20 }, (_, k) => gesturePose('wag', 0.2 + k * 0.03, 0).yaw);
    expect(Math.max(...ys)).toBeGreaterThan(0.05);
    expect(Math.min(...ys)).toBeLessThan(-0.05);
  });
});

describe('aimFromOffset', () => {
  it('points right for a target to the right, and is gentle when the target is close', () => {
    expect(aimFromOffset(400, 0).x).toBeCloseTo(1);
    expect(aimFromOffset(40, 0).x).toBeCloseTo(0.25);
    expect(aimFromOffset(0, 0)).toEqual({ x: 0, y: 0 });
  });
});

describe('talk layer', () => {
  it('does nothing when silent and bobs a little when talking', () => {
    expect(talkLayer(1, 0)).toEqual({ pitch: 0, lift: 0, sy: 1 });
    const t = withTalk(REST, talkLayer(0.15, 1));
    expect(t.pitch).toBeGreaterThan(0);
    expect(t.pitch).toBeLessThan(0.06);
  });
});

describe('easePose', () => {
  it('moves part of the way, and all the way given time', () => {
    const target = { ...REST, yaw: 1 };
    const a = easePose(REST, target, 0.016);
    expect(a.yaw).toBeGreaterThan(0);
    expect(a.yaw).toBeLessThan(1);
    expect(easePose(REST, target, 10).yaw).toBeCloseTo(1);
  });
});

describe('gesture state machine', () => {
  it('a one-shot hands back to the held gesture', () => {
    let s = playGesture(initialGesture(0), 'point', 0, { x: 1, y: 0 });
    s = playGesture(s, 'nod', 1);
    expect(s.current).toBe('nod');
    s = tickGesture(s, 1 + ONE_SHOT.nod + 0.01);
    expect(s.current).toBe('point');
    expect(s.aim).toEqual({ x: 1, y: 0 });
  });
  it('a held gesture asked for mid one-shot waits its turn', () => {
    let s = playGesture(initialGesture(0), 'bow', 0);
    s = playGesture(s, 'point', 0.2, { x: -1, y: 0 });
    expect(s.current).toBe('bow');
    expect(s.held).toBe('point');
    expect(tickGesture(s, 2).current).toBe('point');
  });
  it('re-aiming the held point does not restart its ease', () => {
    let s = playGesture(initialGesture(0), 'point', 0, { x: 1, y: 0 });
    s = playGesture(s, 'point', 3, { x: 0.5, y: 0 });
    expect(s.since).toBe(0);
    expect(s.aim).toEqual({ x: 0.5, y: 0 });
  });
  it('talk is a layer, not a state; idle drops the aim', () => {
    let s = playGesture(initialGesture(0), 'talk', 0);
    expect(s.current).toBe('idle');
    s = playGesture(playGesture(s, 'point', 0, { x: 1, y: 0 }), 'idle', 1);
    expect(s.aim).toBeNull();
    expect(poseFor(s, 1.5, 1.5)).toBeTruthy();
  });
});

describe('stepGesture', () => {
  const total = 5;
  it('honours an explicit gesture', () => expect(stepGesture({ gesture: 'wag', target: '#x' }, 2, total)).toBe('wag'));
  it('points when there is a target, even on the first or last step', () => {
    expect(stepGesture({ target: '#x' }, 2, total)).toBe('point');
    expect(stepGesture({ target: '#x' }, 4, total)).toBe('point');
  });
  it('bows on the first and last steps', () => {
    expect(stepGesture({ pose: 'wave' }, 0, total)).toBe('bow');
    expect(stepGesture({}, 4, total)).toBe('bow');
  });
  it('follows the pose otherwise, without bowing mid-lesson', () => {
    expect(stepGesture({ pose: 'think' }, 2, total)).toBe('think');
    expect(stepGesture({ pose: 'bow' }, 2, total)).toBe('idle');
    expect(stepGesture({}, 2, total)).toBe('idle');
  });
  it('maps every 2D pose to some gesture', () => {
    expect(gestureForPose('cheer')).toBe('hop');
    expect(gestureForPose('oops')).toBe('wag');
    expect(gestureForPose(undefined)).toBe('idle');
  });
});

describe('isWrongEvent', () => {
  const step = { waitFor: 'select-4-4' };
  it('flags the same kind of event with the wrong details', () => expect(isWrongEvent('select-2-3', step)).toBe(true));
  it('never flags the right event, other kinds or internal events', () => {
    expect(isWrongEvent('select-4-4', step)).toBe(false);
    expect(isWrongEvent('placed-7', step)).toBe(false);
    expect(isWrongEvent('__tutorial-hint', step)).toBe(false);
  });
  it('does not flag doing a later step early', () => expect(isWrongEvent('select-5-5', step, ['select-5-5'])).toBe(false));
  it('flags listed wrong events, and ignores un-dashed names', () => {
    expect(isWrongEvent('bust', { waitFor: 'stand', wrong: ['bust'] })).toBe(true);
    expect(isWrongEvent('hit', { waitFor: 'stand' })).toBe(false);
    expect(isWrongEvent('anything', {})).toBe(false);
  });
});

describe('clips', () => {
  it('normalises names from common exporters', () => {
    expect(normClip('Armature|Formal_Bow')).toBe('formalbow');
    expect(normClip('Armature|mixamo.com|Layer0')).toBe('layer0');
    expect(normClip('Finger Wag-No')).toBe('fingerwagno');
  });
  it('maps the clips a rigged GLB provides and leaves the rest procedural', () => {
    const m = resolveClips(['Armature|Idle', 'Formal_Bow', 'Talk_with_Hands_Open', 'finger_wag_no', 'Pointing', 'Run']);
    expect(m).toEqual({ idle: 'Armature|Idle', bow: 'Formal_Bow', talk: 'Talk_with_Hands_Open', wag: 'finger_wag_no', point: 'Pointing' });
    expect(resolveClips([])).toEqual({});
  });
  it('prefers earlier names in the list', () => {
    expect(resolveClips(['Bow', 'Formal_Bow']).bow).toBe('Formal_Bow');
    expect(CLIP_NAMES.bow[0]).toBe('Formal_Bow');
  });
});
