import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadOptions } from 'ploy-core';
import { options } from '../src/options.ts';

const load = (argv: string[], env = {}) =>
  loadOptions(options, { name: 'ftploy', argv, env, cwd: '/nonexistent' });

test('parses the secure option', () => {
  assert.equal(load(['--secure']).secure, true);
  assert.equal(load(['--secure=implicit']).secure, 'implicit');
  assert.equal(load([], { FTPLOY_SECURE: 'false' }).secure, false);
  assert.equal(load([], { FTPLOY_SECURE: 'TRUE' }).secure, true);
  assert.equal(load([]).secure, undefined);
  assert.throws(() => load(['--secure=yes']), /Invalid value for "secure"/);
});
