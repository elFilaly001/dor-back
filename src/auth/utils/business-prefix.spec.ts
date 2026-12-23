import { businessPrefix } from './business-prefix';

describe('businessPrefix', () => {
  it('takes the first letter of the first two words', () => {
    expect(businessPrefix('Atlas Coffee')).toBe('AC');
    expect(businessPrefix('  ali   cup shop ')).toBe('AC');
  });

  it('takes two letters of a one-word name', () => {
    expect(businessPrefix('Bob')).toBe('BO');
    expect(businessPrefix('X')).toBe('X');
  });

  it('removes accents', () => {
    expect(businessPrefix('Épicerie Élan')).toBe('EE');
  });

  it('falls back to Q without Latin letters', () => {
    expect(businessPrefix('مقهى أطلس')).toBe('Q');
    expect(businessPrefix('123')).toBe('Q');
  });
});
