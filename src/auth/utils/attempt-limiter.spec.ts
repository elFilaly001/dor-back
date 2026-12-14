import { AttemptLimiter } from './attempt-limiter';

describe('AttemptLimiter', () => {
  it('refuses after the maximum, per key', () => {
    const limiter = new AttemptLimiter(2, 1000);

    expect([
      limiter.hit('a', 0),
      limiter.hit('a', 0),
      limiter.hit('a', 0),
    ]).toEqual([true, true, false]);
    expect(limiter.hit('b', 0)).toBe(true);
  });

  it('allows again after the window or a clear', () => {
    const limiter = new AttemptLimiter(1, 1000);
    limiter.hit('a', 0);

    expect(limiter.hit('a', 999)).toBe(false);
    expect(limiter.hit('a', 1000)).toBe(true);
    limiter.clear('a');
    expect(limiter.hit('a', 1001)).toBe(true);
  });
});
