import { commonOptions, type OptionSpecs } from 'ploy-core';

export const options = {
  ...commonOptions,
  port: { type: 'number', description: 'Port to connect to (default: 22)' },
  privateKey: { type: 'string', description: 'Path to an SSH private key' },
  concurrency: {
    ...commonOptions.concurrency,
    description: 'Number of parallel connections for uploads (default: 4)',
  },
} satisfies OptionSpecs;
