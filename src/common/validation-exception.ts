import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { translate } from './translate';

// Rules that have a sentence in i18n/*/validation.json.
const RULES = new Set([
  'isDefined',
  'isObject',
  'isString',
  'isBoolean',
  'isEmail',
  'minLength',
  'maxLength',
  'whitelistValidation',
]);

// The name people see, from "fields" in validation.json. The full path wins
// (business.phone before phone); an unknown field keeps its code name.
function fieldName(path: string, property: string): string {
  for (const name of [path.replaceAll('.', '_'), property]) {
    const key = `validation.fields.${name}`;
    const text = translate(key);
    if (text !== key) return text;
  }
  return path;
}

function messages(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((error) => {
    const field = `${parent}${error.property}`;
    const own = Object.entries(error.constraints ?? {}).map(([rule, text]) =>
      translate(`validation.${RULES.has(rule) ? rule : 'invalid'}`, {
        field: fieldName(field, error.property),
        // The length limit is the last number in the default English message.
        limit: text.match(/\d+/g)?.at(-1),
      }),
    );

    return [...own, ...messages(error.children ?? [], `${field}.`)];
  });
}

// Used by the global ValidationPipe, so DTOs need no translation keys.
export function validationException(errors: ValidationError[]) {
  return new BadRequestException(messages(errors));
}
