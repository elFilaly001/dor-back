// Addresses from these providers are approved as soon as the email is verified.
// Any other domain (a company's own, or a throwaway one) waits for a manual check.
const PUBLIC_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.fr',
  'outlook.com',
  'outlook.fr',
  'live.com',
  'live.fr',
  'yahoo.com',
  'yahoo.fr',
  'icloud.com',
]);

// The whole domain must match, so gmail.com.evil.com does not pass.
export function isPublicEmail(email: string): boolean {
  return PUBLIC_DOMAINS.has(
    email.slice(email.lastIndexOf('@') + 1).toLowerCase(),
  );
}

// One key per mailbox, so aliases cannot register many businesses.
// ali+1@gmail.com, a.li@gmail.com and ali@googlemail.com are the same inbox.
export function emailKey(email: string): string {
  const at = email.lastIndexOf('@');
  let local = email.slice(0, at).toLowerCase();
  let domain = email.slice(at + 1).toLowerCase();

  if (!PUBLIC_DOMAINS.has(domain)) return `${local}@${domain}`;

  local = local.split('+')[0];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replaceAll('.', '');

  return `${local}@${domain}`;
}
