import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { loadOptions } from '../src/config.ts';
import { commonOptions } from '../src/options.ts';

const cwd = mkdtempSync(path.join(tmpdir(), 'sftploy-'));
writeFileSync(
  path.join(cwd, 'sftploy.json'),
  JSON.stringify({ host: 'file.example', localRoot: 'build', port: 2222 }),
);

test('reads options from sftploy.json', () => {
  assert.deepEqual(
    loadOptions(commonOptions, {
      name: 'sftploy',
      argv: [],
      env: {},
      cwd,
    }),
    {
      host: 'file.example',
      localRoot: path.join(cwd, 'build'),
      port: 2222,
    },
  );
});

test('environment variables take precedence over sftploy.json', () => {
  const options = loadOptions(commonOptions, {
    name: 'sftploy',
    argv: [],
    env: { SFTPLOY_HOST: 'env.example', sftploy_local_root: 'public' },
    cwd,
  });
  assert.equal(options.host, 'env.example');
  assert.equal(options.localRoot, path.join(cwd, 'public'));
});

test('arguments take precedence over environment variables', () => {
  const options = loadOptions(commonOptions, {
    name: 'sftploy',
    argv: ['--host=args.example', '--port', '22', '--remote-root=/www'],
    env: { SFTPLOY_HOST: 'env.example' },
    cwd,
  });
  assert.equal(options.host, 'args.example');
  assert.equal(options.port, 22);
  assert.equal(options.remoteRoot, '/www');
});

test('a single exclude is a pattern, several are a list', () => {
  assert.equal(
    loadOptions(commonOptions, {
      name: 'sftploy',
      argv: ['--exclude=*.jpg'],
      env: {},
      cwd,
    }).exclude,
    '*.jpg',
  );
  assert.deepEqual(
    loadOptions(commonOptions, {
      name: 'sftploy',
      argv: ['--exclude=*.jpg', '--exclude=*.png'],
      env: {},
      cwd,
    }).exclude,
    ['*.jpg', '*.png'],
  );
});

test('rejects invalid numbers', () => {
  for (const port of ['abc', '0', '-1', '2.5']) {
    assert.throws(
      () =>
        loadOptions(commonOptions, {
          name: 'sftploy',
          argv: [`--port=${port}`],
          env: {},
          cwd,
        }),
      new RegExp(`Invalid value for "port": ${port}`),
    );
  }
});

test('parses boolean options', () => {
  const load = (argv: string[], env = {}) =>
    loadOptions(commonOptions, { name: 'sftploy', argv, env, cwd }).delete;
  assert.equal(load(['--delete']), true);
  assert.equal(load(['--delete=false']), false);
  assert.equal(load([], { SFTPLOY_DELETE: '1' }), true);
  assert.equal(load([], { SFTPLOY_DELETE: 'FALSE' }), false);
  assert.equal(load([]), undefined);
  assert.throws(() => load(['--delete=maybe']), /Invalid value for "delete"/);
});
