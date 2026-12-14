import { readFile } from 'node:fs/promises';
import { deploy, type DeployOptions, type DeployResult } from 'ploy-core';
import SftpClient from 'ssh2-sftp-client';

export interface SftployOptions extends DeployOptions {
  /** Path to a private key file */
  privateKey?: string;
}

export type SftployResult = DeployResult;

export function sftploy(options: SftployOptions): Promise<SftployResult> {
  return deploy({ port: 22, concurrency: 4, ...options }, async (options) => {
    // Errors are reported by the rejected operations, the default listeners
    // would only log them in addition
    const client = new SftpClient('sftploy', {
      error: () => {},
      end: () => {},
      close: () => {},
    });
    await client.connect({
      host: options.host,
      port: options.port,
      username: options.username,
      password: options.password,
      privateKey: options.privateKey
        ? await readFile(options.privateKey)
        : undefined,
    });
    return {
      resolve: (remotePath) => remotePath,
      async ensureDir(remotePath) {
        if (!(await client.exists(remotePath))) {
          await client.mkdir(remotePath, true);
        }
      },
      async upload(localPath, remotePath) {
        await client.fastPut(localPath, remotePath);
      },
      async list(remotePath) {
        return (await client.list(remotePath)).map((entry) => ({
          name: entry.name,
          isDirectory: entry.type === 'd',
        }));
      },
      async removeFile(remotePath) {
        await client.delete(remotePath);
      },
      async removeDir(remotePath) {
        await client.rmdir(remotePath);
      },
      async close() {
        await client.end();
      },
    };
  });
}

export type { ProgressEvent } from 'ploy-core';

export default sftploy;
