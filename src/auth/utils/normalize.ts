// Makes values that people type comparable. Anything that is not a string is
// returned as it is, so validation can still reject it.

export const normalizeEmail = (email: string): string =>
  email.trim().toLowerCase();

export const normalizeName = (value: unknown): unknown =>
  typeof value === 'string'
    ? value.normalize('NFC').replace(/\s+/g, ' ').trim()
    : value;

export const normalizePhone = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;

  let phone = value.replace(/[^\d+]/g, ''); // keep digits and +
  phone = phone.replace(/(?!^)\+/g, ''); // + only allowed at the start

  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`; // 00212... -> +212...

  if (phone.startsWith('+2120'))
    phone = `+212${phone.slice(5)}`; // +212 (0)6... -> +2126...
  else if (/^0\d{9}$/.test(phone))
    phone = `+212${phone.slice(1)}`; // 0612345678
  else if (/^212\d{9}$/.test(phone)) phone = `+${phone}`; // 212612345678

  return phone;
};
