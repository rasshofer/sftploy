import { commonOptions, type OptionSpecs } from 'ploy-core';

export const options = {
  ...commonOptions,
  port: { type: 'number', description: 'Port to connect to (default: 22)' },
  privateKey: { type: 'string', description: 'Path to an SSH private key' },
} satisfies OptionSpecs;
