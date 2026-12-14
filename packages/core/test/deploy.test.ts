import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { deploy, type Connection } from '../src/deploy.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ploy-'));
mkdirSync(path.join(root, 'css'));
writeFileSync(path.join(root, 'index.html'), '');
writeFileSync(path.join(root, 'css', 'style.css'), '');

/**
 * Keeps remote files and directories in memory and records all operations
 * instead of talking to a server
 */
const fakeConnection = (
  overrides: Partial<Connection> = {},
  remote = new Map<string, 'file' | 'directory'>(),
) => {
  const log: string[] = [];
  const connection: Connection = {
    resolve: (remotePath) => remotePath,
    ensureDir: async (remotePath) => {
      log.push(`mkdir ${remotePath}`);
      remote.set(remotePath, 'directory');
    },
    upload: async (_localPath, remotePath) => {
      log.push(`upload ${remotePath}`);
      remote.set(remotePath, 'file');
    },
    list: async (remotePath) =>
      [...remote]
        .filter(([entry]) => path.posix.dirname(entry) === remotePath)
        .map(([entry, type]) => ({
          name: path.posix.basename(entry),
          isDirectory: type === 'directory',
        })),
    removeFile: async (remotePath) => {
      log.push(`rm ${remotePath}`);
      remote.delete(remotePath);
    },
    removeDir: async (remotePath) => {
      log.push(`rmdir ${remotePath}`);
      remote.delete(remotePath);
    },
    close: async () => {
      log.push('close');
    },
    ...overrides,
  };
  return { log, connection, remote };
};

test('creates directories before uploading files', async () => {
  const { log, connection } = fakeConnection();
  const result = await deploy(
    { host: 'example.com', localRoot: root, remoteRoot: '/www' },
    async () => connection,
  );
  assert.deepEqual(result.directories, ['css']);
  assert.deepEqual(result.files.sort(), ['css/style.css', 'index.html']);
  assert.deepEqual(log.slice(0, 2), ['mkdir /www', 'mkdir /www/css']);
  assert.deepEqual(log.slice(2, 4).sort(), [
    'upload /www/css/style.css',
    'upload /www/index.html',
  ]);
  assert.equal(log[4], 'close');
});

test('keeps the original error when closing the connection fails', async () => {
  const { connection } = fakeConnection({
    upload: async () => {
      throw new Error('Upload failed');
    },
    close: async () => {
      throw new Error('Close failed');
    },
  });
  await assert.rejects(
    deploy({ host: 'example.com', localRoot: root }, async () => connection),
    /Upload failed/,
  );
});

test('rejects invalid ports', async () => {
  for (const port of [0, 65536, 2.5, NaN]) {
    await assert.rejects(
      deploy({ host: 'example.com', port, localRoot: root }, async () => {
        throw new Error('Should not connect');
      }),
      /Invalid port/,
    );
  }
});

const manyFiles = () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'ploy-'));
  for (let index = 0; index < 10; index += 1) {
    writeFileSync(path.join(directory, `${index}.txt`), '');
  }
  return directory;
};

test('uploads files in parallel over several connections', async () => {
  let connections = 0;
  let active = 0;
  let maximum = 0;
  const uploaded: string[] = [];
  const result = await deploy(
    { host: 'example.com', localRoot: manyFiles(), concurrency: 3 },
    async () => {
      connections += 1;
      return fakeConnection({
        upload: async (_localPath, remotePath) => {
          active += 1;
          maximum = Math.max(maximum, active);
          await new Promise((resolve) => setTimeout(resolve, 5));
          uploaded.push(remotePath);
          active -= 1;
        },
      }).connection;
    },
  );
  assert.equal(connections, 3);
  assert.equal(maximum, 3);
  assert.equal(uploaded.length, 10);
  assert.equal(result.files.length, 10);
});

test('opens no more connections than there are files', async () => {
  let connections = 0;
  await deploy(
    { host: 'example.com', localRoot: root, concurrency: 8 },
    async () => {
      connections += 1;
      return fakeConnection().connection;
    },
  );
  assert.equal(connections, 2);
});

test('stops uploading after a failed upload', async () => {
  let uploads = 0;
  let closed = 0;
  await assert.rejects(
    deploy(
      { host: 'example.com', localRoot: manyFiles(), concurrency: 2 },
      async () =>
        fakeConnection({
          upload: async () => {
            uploads += 1;
            await new Promise((resolve) => setTimeout(resolve, 5));
            if (uploads === 3) {
              throw new Error('Upload failed');
            }
          },
          close: async () => {
            closed += 1;
          },
        }).connection,
    ),
    /Upload failed/,
  );
  assert.ok(uploads < 10, `${uploads} uploads`);
  assert.equal(closed, 2);
});

const connectionLost = () =>
  new Error('getConnection: Connection lost before handshake');

test('opens connections one after another', async () => {
  let opening = 0;
  let maximum = 0;
  await deploy(
    { host: 'example.com', localRoot: manyFiles(), concurrency: 4 },
    async () => {
      opening += 1;
      maximum = Math.max(maximum, opening);
      await new Promise((resolve) => setTimeout(resolve, 5));
      opening -= 1;
      return fakeConnection().connection;
    },
  );
  assert.equal(maximum, 1);
});

test('continues with fewer connections if a further one fails', async () => {
  let attempts = 0;
  let closed = 0;
  const uploaded: string[] = [];
  const result = await deploy(
    { host: 'example.com', localRoot: manyFiles(), concurrency: 4 },
    async () => {
      attempts += 1;
      if (attempts === 3) {
        throw connectionLost();
      }
      return fakeConnection({
        upload: async (_localPath, remotePath) => {
          uploaded.push(remotePath);
        },
        close: async () => {
          closed += 1;
        },
      }).connection;
    },
  );
  // No further connections are attempted after one failed
  assert.equal(attempts, 3);
  assert.equal(closed, 2);
  assert.equal(uploaded.length, 10);
  assert.equal(result.files.length, 10);
});

test('retries the first connection after transient errors', async () => {
  let attempts = 0;
  const result = await deploy(
    { host: 'example.com', localRoot: root, retryDelay: 1 },
    async () => {
      attempts += 1;
      if (attempts < 3) {
        throw connectionLost();
      }
      return fakeConnection().connection;
    },
  );
  assert.equal(attempts, 3);
  assert.equal(result.files.length, 2);
});

test('gives up connecting after the configured retries', async () => {
  let attempts = 0;
  await assert.rejects(
    deploy(
      { host: 'example.com', localRoot: root, retries: 2, retryDelay: 1 },
      async () => {
        attempts += 1;
        throw connectionLost();
      },
    ),
    /Connection lost before handshake/,
  );
  assert.equal(attempts, 3);
});

test('does not retry other connection errors', async () => {
  let attempts = 0;
  await assert.rejects(
    deploy(
      { host: 'example.com', localRoot: root, retryDelay: 1 },
      async () => {
        attempts += 1;
        throw new Error('All configured authentication methods failed');
      },
    ),
    /authentication methods failed/,
  );
  assert.equal(attempts, 1);
});

test('rejects invalid retry options', async () => {
  for (const options of [
    { retries: -1 },
    { retries: 1.5 },
    { retryDelay: -1 },
    { retryDelay: NaN },
  ]) {
    await assert.rejects(
      deploy({ host: 'example.com', localRoot: root, ...options }, async () => {
        throw new Error('Should not connect');
      }),
      /Invalid retr/,
    );
  }
});

test('rejects an invalid concurrency', async () => {
  await assert.rejects(
    deploy(
      { host: 'example.com', localRoot: root, concurrency: 0 },
      async () => fakeConnection().connection,
    ),
    /Invalid concurrency/,
  );
});

test('deletes stale remote files and directories', async () => {
  const remote = new Map<string, 'file' | 'directory'>([
    ['/www', 'directory'],
    ['/www/old.html', 'file'],
    ['/www/css', 'directory'],
    ['/www/css/old.css', 'file'],
    ['/www/js', 'directory'],
    ['/www/js/old.js', 'file'],
    ['/www/uploads', 'directory'],
    ['/www/uploads/photo.jpg', 'file'],
    ['/www/.env', 'file'],
  ]);
  const { log, connection } = fakeConnection({}, remote);
  const result = await deploy(
    {
      host: 'example.com',
      localRoot: root,
      remoteRoot: '/www',
      exclude: ['uploads', '.env'],
      delete: true,
    },
    async () => connection,
  );
  assert.deepEqual(result.deleted.sort(), [
    'css/old.css',
    'js/',
    'js/old.js',
    'old.html',
  ]);
  assert.deepEqual([...remote.keys()].sort(), [
    '/www',
    '/www/.env',
    '/www/css',
    '/www/css/style.css',
    '/www/index.html',
    '/www/uploads',
    '/www/uploads/photo.jpg',
  ]);
  // Files are deleted before their directories and after all uploads
  assert.ok(log.indexOf('rm /www/js/old.js') < log.indexOf('rmdir /www/js'));
  assert.ok(
    log.indexOf('upload /www/index.html') < log.indexOf('rm /www/old.html'),
  );
});

test('only deletes files matching the files pattern', async () => {
  const remote = new Map<string, 'file' | 'directory'>([
    ['/www', 'directory'],
    ['/www/old.html', 'file'],
    ['/www/robots.txt', 'file'],
  ]);
  const { connection } = fakeConnection({}, remote);
  const result = await deploy(
    {
      host: 'example.com',
      localRoot: root,
      remoteRoot: '/www',
      files: '**/*.html',
      delete: true,
    },
    async () => connection,
  );
  assert.deepEqual(result.deleted, ['old.html']);
  assert.ok(remote.has('/www/robots.txt'));
});

test('keeps remote files without the delete option', async () => {
  const remote = new Map<string, 'file' | 'directory'>([
    ['/www', 'directory'],
    ['/www/old.html', 'file'],
  ]);
  const { connection } = fakeConnection({}, remote);
  const result = await deploy(
    { host: 'example.com', localRoot: root, remoteRoot: '/www' },
    async () => connection,
  );
  assert.deepEqual(result.deleted, []);
  assert.ok(remote.has('/www/old.html'));
});

test('refuses to delete when files is a list', async () => {
  await assert.rejects(
    deploy(
      {
        host: 'example.com',
        localRoot: root,
        files: ['index.html'],
        delete: true,
      },
      async () => fakeConnection().connection,
    ),
    /cannot be combined with a list of files/,
  );
});

test('changes nothing during a dry run', async () => {
  const remote = new Map<string, 'file' | 'directory'>([
    ['/www', 'directory'],
    ['/www/old.html', 'file'],
  ]);
  let connections = 0;
  const { log, connection } = fakeConnection({}, remote);
  const result = await deploy(
    {
      host: 'example.com',
      localRoot: manyFiles(),
      remoteRoot: '/www',
      concurrency: 4,
      delete: true,
      dryRun: true,
    },
    async () => {
      connections += 1;
      return connection;
    },
  );
  assert.equal(result.dryRun, true);
  assert.equal(result.files.length, 10);
  assert.deepEqual(result.deleted, ['old.html']);
  assert.equal(connections, 1);
  assert.deepEqual(log, ['close']);
  assert.deepEqual([...remote.keys()], ['/www', '/www/old.html']);
});

test('reports progress', async () => {
  const remote = new Map<string, 'file' | 'directory'>([
    ['/www', 'directory'],
    ['/www/old', 'directory'],
    ['/www/old/old.html', 'file'],
  ]);
  const events: string[] = [];
  await deploy(
    {
      host: 'example.com',
      localRoot: root,
      remoteRoot: '/www',
      delete: true,
      onProgress: ({ type, path }) => events.push(`${type} ${path}`),
    },
    async () => fakeConnection({}, remote).connection,
  );
  assert.deepEqual(events.slice(0, 2).sort(), [
    'upload css/style.css',
    'upload index.html',
  ]);
  assert.deepEqual(events.slice(2), ['delete old/old.html', 'delete old/']);
});
