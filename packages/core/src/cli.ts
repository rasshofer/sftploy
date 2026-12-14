import { styleText } from 'node:util';
import password from '@inquirer/password';
import { loadOptions, type OptionSpecs } from './config.ts';
import type { DeployOptions, DeployResult } from './deploy.ts';

export interface CliConfig<T extends DeployOptions> {
  /** Package name, also used for the config file and environment variables */
  name: string;
  /** Label used in status messages, e.g. `SFTPloyment` */
  label: string;
  options: OptionSpecs;
  /** Whether the password has to be prompted for */
  needsPassword: (options: Partial<T>) => boolean;
  deploy: (options: T) => Promise<DeployResult>;
}

export async function runCli<T extends DeployOptions>(
  config: CliConfig<T>,
): Promise<void> {
  try {
    const options = loadOptions(config.options, {
      name: config.name,
    }) as Partial<T>;

    if (!options.host) {
      throw new Error('No host provided.');
    }

    if (config.needsPassword(options)) {
      options.password = await password({
        message: 'Enter your password',
        mask: true,
        validate: (value) => !!value || 'Please enter a password.',
      });
    }

    const { files } = await config.deploy(options as T);
    console.log(
      styleText(
        'green',
        `✔ ${config.label} successful (${files.length} file${files.length === 1 ? '' : 's'}).`,
      ),
    );
  } catch (error) {
    console.error(styleText('red', `✖ ${config.label} failed.`));
    console.error(error);
    process.exitCode = 1;
  }
}
