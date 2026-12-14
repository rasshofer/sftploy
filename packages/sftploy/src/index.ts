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
      async close() {
        await client.end();
      },
    };
  });
}

export default sftploy;
