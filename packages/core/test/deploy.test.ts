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
