import { isOpeningHours } from './opening-hours';

describe('isOpeningHours', () => {
  it('accepts open and closed days', () => {
    expect(isOpeningHours({ monday: ['09:00', '18:00'], sunday: [] })).toBe(
      true,
    );
  });

  it.each([
    null,
    [],
    'monday',
    { mon: [] },
    { monday: ['09:00'] },
    { monday: ['9:00', '18:00'] },
    { monday: ['09:00', '24:00'] },
    { monday: '09:00-18:00' },
  ])('rejects %j', (value) => {
    expect(isOpeningHours(value)).toBe(false);
  });
});
