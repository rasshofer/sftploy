import { commonOptions, type OptionSpecs } from 'ploy-core';

export const options = {
  ...commonOptions,
  privateKey: { type: 'string', description: 'Path to an SSH private key' },
} satisfies OptionSpecs;
