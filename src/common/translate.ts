import { I18nContext } from 'nestjs-i18n';

// Translates into the language of the current request (?lang= or Accept-Language).
// Outside a request, such as in a unit test, the key itself is returned.
export function translate(key: string, args?: Record<string, unknown>): string {
  return (I18nContext.current()?.t(key, { args }) as string | undefined) ?? key;
}
