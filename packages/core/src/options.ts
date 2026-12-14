import type { OptionSpecs } from './config.ts';

/** Options shared by all protocols */
export const commonOptions = {
  host: { type: 'string', description: 'Host to connect to' },
  port: { type: 'number', description: 'Port to connect to' },
  username: { type: 'string', description: 'Username' },
  password: {
    type: 'string',
    description: 'Password (prompted for if not provided)',
  },
  files: {
    type: 'patterns',
    description: 'Glob pattern or list of files to upload (default: **/*)',
  },
  localRoot: {
    type: 'string',
    description: 'Local directory to upload (default: current directory)',
  },
  remoteRoot: {
    type: 'string',
    description: 'Remote directory to upload to (default: /)',
  },
  exclude: { type: 'patterns', description: 'Glob patterns to ignore' },
  concurrency: {
    type: 'number',
    description: 'Number of parallel connections for uploads',
  },
  retries: {
    type: 'number',
    description:
      'Number of retries when the server drops the connection while connecting (default: 3)',
  },
  retryDelay: {
    type: 'number',
    description:
      'Milliseconds before the first retry, doubled for each further one (default: 1000)',
  },
  delete: {
    type: 'boolean',
    description: 'Remove remote files that do not exist locally',
  },
  verbose: {
    type: 'boolean',
    description: 'Show each uploaded and deleted file',
  },
  dryRun: {
    type: 'boolean',
    description: 'Show what would be uploaded and deleted without doing it',
  },
} satisfies OptionSpecs;
