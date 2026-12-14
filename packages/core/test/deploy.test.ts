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

/** Records all operations instead of talking to a server */
const fakeConnection = (overrides: Partial<Connection> = {}) => {
  const log: string[] = [];
  const connection: Connection = {
    resolve: (remotePath) => remotePath,
    ensureDir: async (remotePath) => {
      log.push(`mkdir ${remotePath}`);
    },
    upload: async (_localPath, remotePath) => {
      log.push(`upload ${remotePath}`);
    },
    close: async () => {
      log.push('close');
    },
    ...overrides,
  };
  return { log, connection };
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

test('closes open connections if another one fails to connect', async () => {
  let attempts = 0;
  let closed = 0;
  await assert.rejects(
    deploy(
      { host: 'example.com', localRoot: manyFiles(), concurrency: 3 },
      async () => {
        attempts += 1;
        if (attempts === 2) {
          throw new Error('Too many connections');
        }
        return fakeConnection({
          close: async () => {
            closed += 1;
          },
        }).connection;
      },
    ),
    /Too many connections/,
  );
  assert.equal(closed, 2);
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
