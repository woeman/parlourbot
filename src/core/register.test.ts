import { describe, it, expect } from 'vitest';
import {
  LEVELS, BONUS_TIERS, evaluate, changeVow, markDay, emptyRegister, levelFor, weekStart, applyAttendance, allRegisterLines,
  registerLine, scorn, notesCap, registerMood, DUE_LINES, SCORN_GREETS, type RegisterData,
} from './register';
import type { ProfileData } from './profiles';

// 2026-11-30 is a Monday
const reg = (p: Partial<RegisterData>): RegisterData => ({ ...emptyRegister(), ...p });
const days = (from: string, n: number, step = 1) => {
  const out: string[] = [];
  for (let i = 0; i < n; i++) { const d = new Date(from + 'T12:00:00'); d.setDate(d.getDate() + i * step); out.push(d.toISOString().slice(0, 10)); }
  return out;
};

describe('register: ladder and lines', () => {
  it('ten levels, rising thresholds, short lines', () => {
    expect(LEVELS).toHaveLength(10);
    expect(LEVELS[0].name).toBe('Passing Stranger');
    expect(LEVELS[9].name).toBe('Bound to the House');
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].at).toBeGreaterThan(LEVELS[i - 1].at);
    const lines = allRegisterLines();
    expect(new Set(lines).size).toBe(lines.length);
    for (const l of lines) expect(l.split(/\s+/).length, l).toBeLessThanOrEqual(16);
    expect(levelFor(0)).toBe(0);
    expect(levelFor(149)).toBe(1);
    expect(levelFor(1e9)).toBe(9);
  });
  it('scorn rises with level', () => {
    expect([0, 2, 5, 9].map(scorn)).toEqual([0, 1, 2, 3]);
    expect(notesCap(0)).toBe(1);
    expect(notesCap(9)).toBe(4);
  });
  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-03')).toBe('2026-11-30');
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
  });
});

describe('register: evaluation', () => {
  it('no vow, no points', () => {
    const s = evaluate(reg({ days: ['2026-12-01'] }), '2026-12-03');
    expect(s.vow).toBeNull();
    expect(s.points).toBe(0);
    expect(s.current).toBeNull();
  });
  it('daily: each day kept scores, today counts at once', () => {
    const r = reg({ vow: { kind: 'daily' }, since: '2026-12-01', days: ['2026-12-01', '2026-12-02', '2026-12-03'] });
    const s = evaluate(r, '2026-12-03');
    expect(s.kept).toBe(3);
    expect(s.streak).toBe(3);
    expect(s.points).toBe(45);
    expect(s.current).toMatchObject({ done: 1, need: 1, kept: true, daysLeft: 1 });
    expect(evaluate(r, '2026-12-04').current).toMatchObject({ kept: false });
  });
  it('first period is grace; later misses spend a note, then break the streak', () => {
    // vowed Mon 30th, missed Mon, played Tue, missed Wed (note), missed Thu (broken), played Fri
    const r = reg({ vow: { kind: 'daily' }, since: '2026-11-30', days: ['2026-12-01', '2026-12-04'] });
    const s = evaluate(r, '2026-12-04');
    expect(s.recent).toEqual(['grace', 'kept', 'excused', 'missed']);
    expect(s.notes).toBe(0);
    expect(s.streak).toBe(1);
    expect(s.bestStreak).toBe(1);
  });
  it('N a week: needs N different days in the Monday-to-Sunday week', () => {
    const r = reg({ vow: { kind: 'nweek', n: 3 }, since: '2026-11-30', days: ['2026-11-30', '2026-12-02'] });
    expect(evaluate(r, '2026-12-03').current).toMatchObject({ done: 2, need: 3, kept: false, daysLeft: 4 });
    const s = evaluate(markDay(r, '2026-12-06'), '2026-12-06');
    expect(s.current?.kept).toBe(true);
    expect(s.points).toBe(45);
  });
  it('weekly: the streak bonus rises at two and four weeks', () => {
    const r = reg({ vow: { kind: 'weekly' }, since: '2026-11-02', days: days('2026-11-02', 5, 7) });
    const s = evaluate(r, '2026-12-01');
    expect(s.kept).toBe(5);
    expect(s.bonus.name).toBe('Relentless');
    // 25 + 38 (x1.5) + 38 + 50 (x2) + 50
    expect(s.points).toBe(25 + 38 + 38 + 50 + 50);
  });
  it('a long daily run climbs the ladder, earns notes and the top bonus', () => {
    const r = reg({ vow: { kind: 'daily' }, since: '2026-01-01', days: days('2026-01-01', 300) });
    const s = evaluate(r, '2026-10-27');
    expect(s.streak).toBe(300);
    expect(s.bonus.mult).toBe(BONUS_TIERS[BONUS_TIERS.length - 1].mult);
    expect(s.level).toBeGreaterThanOrEqual(8);
    expect(s.notes).toBe(s.notesCap);
  });
  it('changing the vow banks points and notes and restarts the streak', () => {
    const r = reg({ vow: { kind: 'daily' }, since: '2026-12-01', days: ['2026-12-01', '2026-12-02'] });
    const c = changeVow(r, { kind: 'nweek', n: 9 }, '2026-12-02');
    expect(c.vow).toEqual({ kind: 'nweek', n: 6 });
    expect(c.bankedPoints).toBe(30);
    expect(c.bankedBest).toBe(2);
    const s = evaluate(c, '2026-12-02');
    expect(s.points).toBe(30); // today's day is attended, but 1 of 6
    expect(s.streak).toBe(0);
    const off = changeVow(c, null, '2026-12-02');
    expect(evaluate(off, '2026-12-03')).toMatchObject({ vow: null, points: 30, bestStreak: 2 });
  });
});

describe('register: attendance', () => {
  it('marks the day once and reports a vow kept just now and a level up', () => {
    const d = { register: reg({ vow: { kind: 'nweek', n: 2 }, since: '2026-11-30', days: ['2026-11-30'], bankedPoints: 30 }) } as ProfileData;
    const a = applyAttendance(d, '2026-12-01');
    expect(a.keptNow).toBe(true);
    expect(a.levelUp).toBe(1); // 30 + 30 = 60
    expect(a.next.days).toEqual(['2026-11-30', '2026-12-01']);
    const again = applyAttendance({ register: a.next } as ProfileData, '2026-12-01');
    expect(again).toMatchObject({ keptNow: false, levelUp: null });
    expect(markDay(a.next, '2026-12-01')).toBe(a.next);
  });
  it('Podrick picks a line for a committed profile only', () => {
    expect(registerLine(evaluate(reg({}), '2026-12-01'), 0.5)).toBeNull();
    const s = evaluate(reg({ vow: { kind: 'daily' }, since: '2026-12-01', days: ['2026-12-01'] }), '2026-12-01');
    expect(typeof registerLine(s, 0.3)).toBe('string');
  });
});

describe('register: home mood', () => {
  const base = { greet: 'Good afternoon', line: 'It is raining.', reason: 'time' };
  const now = new Date('2026-12-03T15:00:00');
  it('leaves uncommitted profiles and first visits alone', () => {
    expect(registerMood(base, {}, 'Ada', now)).toBe(base);
    const d = { register: reg({ vow: { kind: 'daily' }, since: '2026-12-01' }) };
    expect(registerMood({ ...base, reason: 'first' }, d, 'Ada', now).reason).toBe('first');
  });
  it('nags when the vow is due, and greets rudely at high levels', () => {
    const due = registerMood(base, { register: reg({ vow: { kind: 'daily' }, since: '2026-12-03' }) }, 'Ada', now);
    expect(DUE_LINES[0]).toContain(due.line);
    expect(due.greet).toBe('Good afternoon');
    const old = registerMood(base, { register: reg({ vow: { kind: 'daily' }, since: '2026-12-03', bankedPoints: 9000 }) }, 'Ada', now);
    expect(SCORN_GREETS[3]).toContain(old.greet);
    expect(DUE_LINES[3]).toContain(old.line);
  });
});
