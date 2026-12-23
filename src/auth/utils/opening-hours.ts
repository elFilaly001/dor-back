import { registerDecorator, type ValidationOptions } from 'class-validator';

const DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

export type OpeningHours = Partial<Record<(typeof DAYS)[number], string[]>>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// [] is a closed day, otherwise [open, close].
const isDay = (hours: unknown) =>
  Array.isArray(hours) &&
  (hours.length === 0 ||
    (hours.length === 2 &&
      hours.every((time) => typeof time === 'string' && TIME.test(time))));

export const isOpeningHours = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.entries(value).every(
    ([day, hours]) => (DAYS as readonly string[]).includes(day) && isDay(hours),
  );

export function IsOpeningHours(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'openingHours',
      target: target.constructor,
      propertyName,
      options,
      validator: {
        validate: isOpeningHours,
        defaultMessage: () => 'openingHours is not valid',
      },
    });
}
