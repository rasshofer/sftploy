import path from 'node:path';
import { Client } from 'basic-ftp';
import { deploy, type DeployOptions, type DeployResult } from 'ploy-core';

export interface FtployOptions extends DeployOptions {
  /** `true` for explicit FTPS (AUTH TLS), `'implicit'` for implicit FTPS */
  secure?: boolean | 'implicit';
}

export type FtployResult = DeployResult;

export function ftploy(options: FtployOptions): Promise<FtployResult> {
  const port = options.secure === 'implicit' ? 990 : 21;
  return deploy({ port, concurrency: 2, ...options }, async (options) => {
    const client = new Client();
    try {
      await client.access({
        host: options.host,
        port: options.port,
        user: options.username,
        password: options.password,
        secure: options.secure,
      });
      // `ensureDir` changes the working directory, so all remote paths are
      // resolved against the initial one
      const cwd = await client.pwd();
      return {
        resolve: (remotePath) => path.posix.resolve(cwd, remotePath),
        async ensureDir(remotePath) {
          await client.ensureDir(remotePath);
        },
        async upload(localPath, remotePath) {
          await client.uploadFrom(localPath, remotePath);
        },
        async list(remotePath) {
          return (await client.list(remotePath)).map((entry) => ({
            name: entry.name,
            isDirectory: entry.isDirectory,
          }));
        },
        async removeFile(remotePath) {
          await client.remove(remotePath);
        },
        async removeDir(remotePath) {
          await client.removeEmptyDir(remotePath);
        },
        async close() {
          client.close();
        },
      };
    } catch (error) {
      client.close();
      throw error;
    }
  });
}

export type { ProgressEvent } from 'ploy-core';

export default ftploy;
