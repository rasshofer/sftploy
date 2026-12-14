#!/usr/bin/env node
import { runCli } from 'ploy-core';
import { sftploy, type SftployOptions } from './index.ts';
import { options } from './options.ts';

await runCli<SftployOptions>({
  name: 'sftploy',
  label: 'SFTPloyment',
  options,
  needsPassword: (options) => !options.password && !options.privateKey,
  deploy: sftploy,
});
