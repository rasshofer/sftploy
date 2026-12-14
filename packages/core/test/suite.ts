import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import type { DeployOptions, DeployResult } from '../src/deploy.ts';

/** Direct access to the server to verify the results of a deployment */
export interface Remote {
  /** Contents of all files below a directory, keyed by their relative path */
  read(directory: string): Promise<Record<string, string>>;
  exists(remotePath: string): Promise<boolean>;
  close(): Promise<void>;
}

export interface Server<T extends DeployOptions> {
  name: string;
  options: T;
  /** Directory deployments go to, relative to the login directory */
  root: string;
  deploy(options: T): Promise<DeployResult>;
  connect(): Promise<Remote>;
}

const waitForPort = async (host: string, port: number) => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const open = await new Promise<boolean>((resolve) => {
      const socket = connect(port, host)
        .once('connect', () => resolve(true))
        .once('error', () => resolve(false));
      socket.unref();
      setTimeout(() => socket.destroy(), 500).unref();
    });
    if (open) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${host}:${port} is not reachable`);
};

export const fixture = () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ploy-'));
  mkdirSync(path.join(root, 'css'));
  mkdirSync(path.join(root, 'img', 'icons'), { recursive: true });
  writeFileSync(path.join(root, 'index.html'), '<h1>Hello</h1>');
  writeFileSync(path.join(root, '.htaccess'), 'Options -Indexes');
  writeFileSync(path.join(root, 'css', 'style.css'), 'h1 { color: red; }');
  writeFileSync(path.join(root, 'img', 'icons', 'logo.svg'), '<svg></svg>');
  writeFileSync(path.join(root, 'notes.txt'), 'private');
  return root;
};

export function integrationSuite<T extends DeployOptions>(server: Server<T>) {
  describe(server.name, () => {
    let remote: Remote;
    const target = () => path.posix.join(server.root, randomUUID());
    const deploy = (options: Partial<DeployOptions>) =>
      server.deploy({ ...server.options, ...options });

    before(async () => {
      await waitForPort(server.options.host, server.options.port!);
      // The server may accept connections before it is fully set up
      for (let attempt = 0; ; attempt += 1) {
        try {
          remote = await server.connect();
          break;
        } catch (error) {
          if (attempt === 20) {
            throw error;
          }
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    });

    after(() => remote?.close());

    test('uploads all files to a new nested directory', async () => {
      const remoteRoot = path.posix.join(target(), 'nested');
      const result = await deploy({ localRoot: fixture(), remoteRoot });
      assert.deepEqual(result.directories, ['css', 'img', 'img/icons']);
      assert.deepEqual(await remote.read(remoteRoot), {
        '.htaccess': 'Options -Indexes',
        'css/style.css': 'h1 { color: red; }',
        'img/icons/logo.svg': '<svg></svg>',
        'index.html': '<h1>Hello</h1>',
        'notes.txt': 'private',
      });
    });

    test('overwrites files on subsequent deployments', async () => {
      const localRoot = fixture();
      const remoteRoot = target();
      await deploy({ localRoot, remoteRoot });
      writeFileSync(path.join(localRoot, 'index.html'), '<h1>Updated</h1>');
      await deploy({ localRoot, remoteRoot });
      assert.equal(
        (await remote.read(remoteRoot))['index.html'],
        '<h1>Updated</h1>',
      );
    });

    test('skips excluded files', async () => {
      const remoteRoot = target();
      await deploy({
        localRoot: fixture(),
        remoteRoot,
        exclude: ['notes.txt', 'img/**'],
      });
      assert.deepEqual(Object.keys(await remote.read(remoteRoot)).sort(), [
        '.htaccess',
        'css/style.css',
        'index.html',
      ]);
    });

    test('creates the parents of explicitly listed files', async () => {
      const remoteRoot = target();
      await deploy({
        localRoot: fixture(),
        remoteRoot,
        files: ['img/icons/logo.svg', 'index.html'],
      });
      assert.deepEqual(await remote.read(remoteRoot), {
        'img/icons/logo.svg': '<svg></svg>',
        'index.html': '<h1>Hello</h1>',
      });
    });

    test('uploads over several connections', async () => {
      const remoteRoot = target();
      await deploy({ localRoot: fixture(), remoteRoot, concurrency: 3 });
      assert.equal(Object.keys(await remote.read(remoteRoot)).length, 5);
    });

    test('deletes stale files and directories', async () => {
      const localRoot = fixture();
      const remoteRoot = target();
      await deploy({ localRoot, remoteRoot });
      rmSync(path.join(localRoot, 'css'), { recursive: true });
      rmSync(path.join(localRoot, 'index.html'));
      rmSync(path.join(localRoot, 'notes.txt'));
      const result = await deploy({
        localRoot,
        remoteRoot,
        exclude: 'notes.txt',
        delete: true,
      });
      assert.deepEqual(result.deleted.sort(), [
        'css/',
        'css/style.css',
        'index.html',
      ]);
      assert.deepEqual(await remote.read(remoteRoot), {
        '.htaccess': 'Options -Indexes',
        'img/icons/logo.svg': '<svg></svg>',
        'notes.txt': 'private',
      });
      assert.equal(
        await remote.exists(path.posix.join(remoteRoot, 'css')),
        false,
      );
    });

    test('changes nothing during a dry run', async () => {
      const localRoot = fixture();
      const remoteRoot = target();
      await deploy({ localRoot, remoteRoot });
      rmSync(path.join(localRoot, 'index.html'));
      writeFileSync(path.join(localRoot, 'new.html'), '<h1>New</h1>');
      const result = await deploy({
        localRoot,
        remoteRoot,
        delete: true,
        dryRun: true,
      });
      assert.equal(result.dryRun, true);
      assert.ok(result.files.includes('new.html'));
      assert.deepEqual(result.deleted, ['index.html']);
      const files = await remote.read(remoteRoot);
      assert.equal(files['index.html'], '<h1>Hello</h1>');
      assert.equal(files['new.html'], undefined);
    });

    test('fails with wrong credentials', async () => {
      await assert.rejects(
        deploy({
          localRoot: fixture(),
          remoteRoot: target(),
          password: 'wrong',
        }),
      );
    });
  });
}
