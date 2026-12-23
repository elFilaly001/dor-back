// The ticket prefix of a business, made once from its name at registration:
// "Atlas Coffee" -> "AC", "Bob" -> "BO". Names without Latin letters (Arabic)
// get "Q". It can repeat across businesses: tickets are always scoped to one.
export const businessPrefix = (name: string): string => {
  const words = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // é -> e
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter(Boolean);

  if (words.length === 0) return 'Q';
  if (words.length === 1) return words[0].slice(0, 2);
  return words[0][0] + words[1][0];
};
