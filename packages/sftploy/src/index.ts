import { readFile } from 'node:fs/promises';
import SftpClient from 'ssh2-sftp-client';
import { collectFiles, remotePath } from './files.ts';

export interface SftployOptions {
  host: string;
  port?: number;
  username?: string;
  password?: string;
  /** Path to a private key file */
  privateKey?: string;
  /** Glob pattern or explicit list of files (relative to `localRoot`) */
  files?: string | string[];
  localRoot?: string;
  remoteRoot?: string;
  /** Glob patterns to ignore (only applied when `files` is a pattern) */
  exclude?: string | string[];
}

export interface SftployResult {
  directories: string[];
  files: string[];
}

export async function sftploy(opts: SftployOptions): Promise<SftployResult> {
  const options = {
    port: 22,
    files: '**/*',
    localRoot: process.cwd(),
    remoteRoot: '/',
    ...opts,
  };

  const { directories, files } = await collectFiles(options);
  const client = new SftpClient();

  await client.connect({
    host: options.host,
    port: options.port,
    username: options.username,
    password: options.password,
    privateKey: options.privateKey
      ? await readFile(options.privateKey)
      : undefined,
  });

  try {
    for (const directory of ['', ...directories]) {
      const target = remotePath(options.remoteRoot, directory);
      if (!(await client.exists(target))) {
        await client.mkdir(target, true);
      }
    }
    for (const file of files) {
      await client.fastPut(
        file.local,
        remotePath(options.remoteRoot, file.relative),
      );
    }
  } finally {
    await client.end();
  }

  return { directories, files: files.map((file) => file.relative) };
}

export default sftploy;
