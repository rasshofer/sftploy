import { commonOptions, type OptionSpecs } from 'ploy-core';

function parseSecure(value: unknown): boolean | 'implicit' {
  switch (String(value).toLowerCase()) {
    case 'true':
      return true;
    case 'false':
      return false;
    case 'implicit':
      return 'implicit';
    default:
      throw new Error(
        `Invalid value for "secure": ${String(value)} (expected true, false or implicit)`,
      );
  }
}

export const options = {
  ...commonOptions,
  secure: {
    type: 'string',
    description: 'Use FTPS: true (explicit) or implicit',
    flagValue: 'true',
    parse: parseSecure,
  },
} satisfies OptionSpecs;
