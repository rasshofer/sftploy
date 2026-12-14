#!/usr/bin/env node
import { createRequire } from 'node:module';
import { runCli } from 'ploy-core';
import { ftploy, type FtployOptions } from './index.ts';
import { options } from './options.ts';

await runCli<FtployOptions>({
  name: 'ftploy',
  version: createRequire(import.meta.url)('../package.json').version,
  label: 'FTPloyment',
  protocol: 'FTP',
  options,
  needsPassword: (options) => !options.password,
  deploy: ftploy,
});
