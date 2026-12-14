import { emailKey, isPublicEmail } from './email-domain';

describe('email domains', () => {
  it('matches the whole domain only', () => {
    expect(isPublicEmail('a@Gmail.com')).toBe(true);
    expect(isPublicEmail('a@gmail.com.evil.com')).toBe(false);
    expect(isPublicEmail('a@notgmail.com')).toBe(false);
  });

  it('gives aliases of one inbox the same key', () => {
    expect(emailKey('A.li+shop@googlemail.com')).toBe('ali@gmail.com');
    expect(emailKey('ali+2@hotmail.com')).toBe('ali@hotmail.com');
    // A company may really use dots and plus signs for different people.
    expect(emailKey('a.li+x@company.ma')).toBe('a.li+x@company.ma');
  });
});
