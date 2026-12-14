#!/usr/bin/env node
import { styleText } from 'node:util';
import password from '@inquirer/password';
import { loadOptions } from './config.ts';
import { sftploy } from './index.ts';

try {
  const options = loadOptions();

  if (!options.host) {
    throw new Error('No host provided.');
  }

  if (!options.password && !options.privateKey) {
    options.password = await password({
      message: 'Enter your password',
      mask: true,
      validate: (value) => !!value || 'Please enter a password.',
    });
  }

  const { files } = await sftploy({ ...options, host: options.host });
  console.log(
    styleText(
      'green',
      `✔ SFTPloyment successful (${files.length} file${files.length === 1 ? '' : 's'}).`,
    ),
  );
} catch (error) {
  console.error(styleText('red', '✖ SFTPloyment failed.'));
  console.error(error);
  process.exitCode = 1;
}
