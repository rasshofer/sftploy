import assert from 'node:assert/strict';
import { test } from 'node:test';
import { help, type CliConfig } from '../src/cli.ts';
import { commonOptions } from '../src/options.ts';

const config: CliConfig<never> = {
  name: 'sftploy',
  version: '1.2.3',
  label: 'SFTPloyment',
  protocol: 'SFTP',
  options: {
    ...commonOptions,
    secure: { type: 'string', description: 'Use TLS', flagValue: 'true' },
  },
  needsPassword: () => false,
  deploy: async () => ({
    directories: [],
    files: [],
    deleted: [],
    dryRun: false,
  }),
};

test('lists all options in the help', () => {
  const text = help(config);
  assert.match(text, /^Usage: sftploy \[options\]/);
  assert.match(text, /SFTPLOY_\* environment variables/);
  assert.match(text, /--port <number> +Port to connect to/);
  assert.match(text, /--remote-root <value> +Remote directory/);
  assert.match(text, /--secure \[<value>\] +Use TLS/);
  assert.match(text, /--delete +Remove remote files/);
  assert.match(text, /-v, --version +Show the version/);
});
