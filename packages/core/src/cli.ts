import { styleText } from 'node:util';
import password from '@inquirer/password';
import { kebabCase, loadOptions, type OptionSpecs } from './config.ts';
import type { DeployOptions, DeployResult, ProgressEvent } from './deploy.ts';

export interface CliConfig<T extends DeployOptions> {
  /** Package name, also used for the config file and environment variables */
  name: string;
  version: string;
  /** Label used in status messages, e.g. `SFTPloyment` */
  label: string;
  /** Protocol shown in the help, e.g. `SFTP` */
  protocol: string;
  options: OptionSpecs;
  /** Whether the password has to be prompted for */
  needsPassword: (options: Partial<T>) => boolean;
  deploy: (options: T) => Promise<DeployResult>;
}

export function help({ name, protocol, options }: CliConfig<never>): string {
  const rows = Object.entries(options).map(([key, spec]) => {
    const value = spec.type === 'number' ? '<number>' : '<value>';
    const flag = `--${kebabCase(key)}`;
    return [
      spec.type === 'boolean'
        ? flag
        : `${flag} ${spec.flagValue === undefined ? value : `[${value}]`}`,
      spec.description,
    ];
  });
  rows.push(
    ['-h, --help', 'Show this help'],
    ['-v, --version', 'Show the version'],
  );
  const width = Math.max(...rows.map(([flag]) => flag!.length));
  return [
    `Usage: ${name} [options]`,
    '',
    `Deploys files via ${protocol}. All options may also be set as ${name.toUpperCase()}_* environment variables (e.g. ${name.toUpperCase()}_REMOTE_ROOT) or in a ${name}.json file.`,
    '',
    'Options:',
    ...rows.map(
      ([flag, description]) => `  ${flag!.padEnd(width)}  ${description}`,
    ),
  ].join('\n');
}

export async function runCli<T extends DeployOptions>(
  config: CliConfig<T>,
  argv = process.argv.slice(2),
): Promise<void> {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(help(config as CliConfig<never>));
    return;
  }
  if (argv.includes('--version') || argv.includes('-v')) {
    console.log(config.version);
    return;
  }

  try {
    const { verbose, ...rest } = loadOptions(config.options, {
      name: config.name,
      argv,
    });
    const options = rest as Partial<T>;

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

    const log = ({ type, path }: ProgressEvent) =>
      console.log(
        type === 'upload'
          ? `${styleText('green', '+')} ${path}`
          : `${styleText('red', '-')} ${path}`,
      );

    const { files, deleted, dryRun } = await config.deploy({
      ...options,
      onProgress: verbose ? log : undefined,
    } as T);

    if (dryRun) {
      for (const file of files) {
        log({ type: 'upload', path: file });
      }
      for (const entry of deleted) {
        log({ type: 'delete', path: entry });
      }
      console.log(
        styleText(
          'yellow',
          `Dry run: ${files.length} file${files.length === 1 ? '' : 's'} would be uploaded, ${deleted.length} deleted. Nothing was changed.`,
        ),
      );
      return;
    }

    const summary = [
      `${files.length} file${files.length === 1 ? '' : 's'} uploaded`,
      ...(deleted.length ? [`${deleted.length} deleted`] : []),
    ].join(', ');
    console.log(
      styleText('green', `✔ ${config.label} successful (${summary}).`),
    );
  } catch (error) {
    console.error(styleText('red', `✖ ${config.label} failed.`));
    console.error(error);
    process.exitCode = 1;
  }
}
