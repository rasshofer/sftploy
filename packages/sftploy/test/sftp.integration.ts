import path from 'node:path';
import { integrationSuite, type Remote } from 'ploy-core/testing';
import SftpClient from 'ssh2-sftp-client';
import { sftploy } from '../src/index.ts';

const options = {
  host: 'localhost',
  port: 2222,
  username: 'test',
  password: 'test',
};

async function connect(): Promise<Remote> {
  const client = new SftpClient();
  await client.connect(options);
  const read = async (directory: string, prefix = '') => {
    const files: Record<string, string> = {};
    for (const entry of await client.list(directory)) {
      const relative = path.posix.join(prefix, entry.name);
      const remote = path.posix.join(directory, entry.name);
      if (entry.type === 'd') {
        Object.assign(files, await read(remote, relative));
      } else {
        files[relative] = String(await client.get(remote));
      }
    }
    return files;
  };
  return {
    read: (directory) => read(directory),
    exists: async (remotePath) => !!(await client.exists(remotePath)),
    close: async () => {
      await client.end();
    },
  };
}

integrationSuite({
  name: 'sftploy',
  options,
  root: '/upload',
  deploy: sftploy,
  connect,
});
