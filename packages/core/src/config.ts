import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

export interface OptionSpec {
  /**
   * `patterns` accepts several values, a single one is passed on as a glob
   * pattern and several ones as a list
   */
  type: 'string' | 'number' | 'boolean' | 'patterns';
  description: string;
  /** Value used when the option is passed as a flag without a value */
  flagValue?: string;
  /** Custom conversion of the raw value */
  parse?: (value: unknown) => unknown;
}

export type OptionSpecs = Record<string, OptionSpec>;

type RawValue = string | string[] | number | boolean;

export const kebabCase = (key: string) =>
  key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
const snakeCase = (key: string) => kebabCase(key).replace(/-/g, '_');

function fromArgs(specs: OptionSpecs, argv: string[]) {
  const options: Record<string, { type: 'string'; multiple: boolean }> = {};
  const flags = new Map<string, string>();
  for (const [key, spec] of Object.entries(specs)) {
    const definition = {
      type: 'string' as const,
      multiple: spec.type === 'patterns',
    };
    options[key] = definition;
    options[kebabCase(key)] = definition;
    const flagValue = spec.type === 'boolean' ? 'true' : spec.flagValue;
    if (flagValue !== undefined) {
      flags.set(`--${key}`, flagValue);
      flags.set(`--${kebabCase(key)}`, flagValue);
    }
  }
  const { values } = parseArgs({
    args: argv.map((arg) =>
      flags.has(arg) ? `${arg}=${flags.get(arg)}` : arg,
    ),
    options,
    allowPositionals: false,
  });
  const result: Record<string, RawValue> = {};
  for (const key of Object.keys(specs)) {
    const value = values[key] ?? values[kebabCase(key)];
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

function fromEnv(specs: OptionSpecs, env: NodeJS.ProcessEnv, prefix: string) {
  const result: Record<string, RawValue> = {};
  for (const key of Object.keys(specs)) {
    const name = `${prefix}_${snakeCase(key)}`;
    const value = env[name.toUpperCase()] ?? env[name.toLowerCase()];
    if (value !== undefined && value !== '') {
      result[key] = value;
    }
  }
  return result;
}

function fromFile(specs: OptionSpecs, file: string) {
  if (!existsSync(file)) {
    return {};
  }
  const data = JSON.parse(readFileSync(file, 'utf8')) as Record<
    string,
    RawValue
  >;
  const result: Record<string, RawValue> = {};
  for (const key of Object.keys(specs)) {
    if (data[key] !== undefined) {
      result[key] = data[key];
    }
  }
  return result;
}

function convert(key: string, spec: OptionSpec, value: RawValue): unknown {
  if (spec.parse) {
    return spec.parse(value);
  }
  switch (spec.type) {
    case 'number': {
      const number = Number(value);
      if (!Number.isInteger(number) || number < 1) {
        throw new Error(
          `Invalid value for "${key}": ${String(value)} (expected a positive integer)`,
        );
      }
      return number;
    }
    case 'boolean':
      if (['true', '1'].includes(String(value).toLowerCase())) {
        return true;
      }
      if (['false', '0'].includes(String(value).toLowerCase())) {
        return false;
      }
      throw new Error(
        `Invalid value for "${key}": ${String(value)} (expected true or false)`,
      );
    case 'patterns':
      return Array.isArray(value) && value.length === 1 ? value[0] : value;
    default:
      return String(value);
  }
}

/**
 * Merges options from CLI arguments, environment variables (prefixed with the
 * name) and the `<name>.json` file (in that order of precedence)
 */
export function loadOptions(
  specs: OptionSpecs,
  {
    name,
    argv = process.argv.slice(2),
    env = process.env,
    cwd = process.cwd(),
  }: {
    name: string;
    argv?: string[];
    env?: NodeJS.ProcessEnv;
    cwd?: string;
  },
): Record<string, unknown> {
  const merged = {
    ...fromFile(specs, path.resolve(cwd, `${name}.json`)),
    ...fromEnv(specs, env, name),
    ...fromArgs(specs, argv),
  };

  const options: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(merged)) {
    options[key] = convert(key, specs[key]!, value);
  }
  if (typeof options.localRoot === 'string') {
    options.localRoot = path.resolve(cwd, options.localRoot);
  }
  return options;
}
