import { describe, expect, it } from 'vitest';
import { evaluateTechCheck, megabitsPerSecond } from './tech-check';

const good = { cameraOk: true, microphoneOk: true, rttMs: 40, turnOk: true, uploadMbps: 20 };

describe('evaluateTechCheck', () => {
  it('passes a good setup', () => {
    expect(evaluateTechCheck(good)).toEqual({
      camera: 'pass',
      microphone: 'pass',
      network: 'pass',
      turn: 'pass',
      upload: 'pass',
      passed: true,
    });
  });

  it('fails without a camera, a microphone, a measurement or enough upload', () => {
    expect(evaluateTechCheck({ ...good, cameraOk: false }).passed).toBe(false);
    expect(evaluateTechCheck({ ...good, microphoneOk: false }).passed).toBe(false);
    expect(evaluateTechCheck({ ...good, rttMs: null }).passed).toBe(false);
    expect(evaluateTechCheck({ ...good, rttMs: 401 }).passed).toBe(false);
    expect(evaluateTechCheck({ ...good, uploadMbps: null }).passed).toBe(false);
    expect(evaluateTechCheck({ ...good, uploadMbps: 1.99 }).upload).toBe('fail');
  });

  it('warns about a slow but usable connection', () => {
    const slow = evaluateTechCheck({ ...good, rttMs: 200, uploadMbps: 3 });
    expect(slow.network).toBe('warn');
    expect(slow.upload).toBe('warn');
    expect(slow.passed).toBe(true);
  });

  it('never fails the check for a missing relay alone', () => {
    const result = evaluateTechCheck({ ...good, turnOk: false });
    expect(result.turn).toBe('warn');
    expect(result.passed).toBe(true);
  });
});

describe('megabitsPerSecond', () => {
  it('converts bytes and seconds', () => {
    expect(megabitsPerSecond(2_000_000, 2)).toBe(8);
    expect(megabitsPerSecond(1_250_000, 1)).toBe(10);
  });
  it('refuses a non-positive duration', () => {
    expect(megabitsPerSecond(1000, 0)).toBeNull();
    expect(megabitsPerSecond(1000, -1)).toBeNull();
  });
});
