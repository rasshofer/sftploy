#!/usr/bin/env node
import { createRequire } from 'node:module';
import { runCli } from 'ploy-core';
import { sftploy, type SftployOptions } from './index.ts';
import { options } from './options.ts';

await runCli<SftployOptions>({
  name: 'sftploy',
  version: createRequire(import.meta.url)('../package.json').version,
  label: 'SFTPloyment',
  protocol: 'SFTP',
  options,
  needsPassword: (options) => !options.password && !options.privateKey,
  deploy: sftploy,
});
