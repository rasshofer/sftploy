import path from 'node:path';
import { Writable } from 'node:stream';
import { Client } from 'basic-ftp';
import { integrationSuite, type Remote } from 'ploy-core/testing';
import { ftploy, type FtployOptions } from '../src/index.ts';

const servers: { name: string; options: FtployOptions }[] = [
  {
    name: 'ftploy (FTP)',
    options: {
      host: 'localhost',
      port: 2121,
      username: 'test',
      password: 'test',
    },
  },
  {
    name: 'ftploy (FTPS)',
    options: {
      host: 'localhost',
      port: 2122,
      username: 'test',
      password: 'test',
      secure: true,
    },
  },
];

async function connect(options: FtployOptions): Promise<Remote> {
  const client = new Client();
  await client.access({
    host: options.host,
    port: options.port,
    user: options.username,
    password: options.password,
    secure: options.secure,
  });
  const download = async (remote: string) => {
    const chunks: Buffer[] = [];
    await client.downloadTo(
      new Writable({
        write(chunk, _encoding, callback) {
          chunks.push(chunk);
          callback();
        },
      }),
      remote,
    );
    return Buffer.concat(chunks).toString();
  };
  const read = async (directory: string, prefix = '') => {
    const files: Record<string, string> = {};
    for (const entry of await client.list(directory)) {
      const relative = path.posix.join(prefix, entry.name);
      const remote = path.posix.join(directory, entry.name);
      if (entry.isDirectory) {
        Object.assign(files, await read(remote, relative));
      } else {
        files[relative] = await download(remote);
      }
    }
    return files;
  };
  return {
    read: (directory) => read(directory),
    exists: async (remotePath) =>
      (await client.list(path.posix.dirname(remotePath))).some(
        (entry) => entry.name === path.posix.basename(remotePath),
      ),
    close: async () => client.close(),
  };
}

for (const server of servers) {
  integrationSuite({
    name: server.name,
    options: server.options,
    root: 'deployments',
    deploy: ftploy,
    connect: () => connect(server.options),
  });
}
