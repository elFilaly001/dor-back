import { isAllowedOrigin } from './allowed-origin';

describe('isAllowedOrigin', () => {
  const before = process.env.FRONTEND_URL;
  afterAll(() => {
    process.env.FRONTEND_URL = before;
  });

  it('allows the frontend and clients without an Origin', () => {
    process.env.FRONTEND_URL = 'http://localhost:3001/';

    expect(isAllowedOrigin('http://localhost:3001')).toBe(true);
    expect(isAllowedOrigin(undefined)).toBe(true);
  });

  it('refuses any other origin, and all of them without a frontend', () => {
    process.env.FRONTEND_URL = 'http://localhost:3001';
    for (const origin of [
      'http://evil.test',
      'http://localhost:3002',
      'null',
    ]) {
      expect(isAllowedOrigin(origin)).toBe(false);
    }

    process.env.FRONTEND_URL = '';
    expect(isAllowedOrigin('http://localhost:3001')).toBe(false);
  });
});
