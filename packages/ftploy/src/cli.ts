#!/usr/bin/env node
import { runCli } from 'ploy-core';
import { ftploy, type FtployOptions } from './index.ts';
import { options } from './options.ts';

await runCli<FtployOptions>({
  name: 'ftploy',
  label: 'FTPloyment',
  options,
  needsPassword: (options) => !options.password,
  deploy: ftploy,
});
