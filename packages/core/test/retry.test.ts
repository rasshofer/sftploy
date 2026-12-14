import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTransientError, withRetry } from '../src/retry.ts';

const withCode = (message: string, code: string) =>
  Object.assign(new Error(message), { code });

test('treats dropped connections as transient', () => {
  assert.ok(isTransientError(withCode('read ECONNRESET', 'ECONNRESET')));
  assert.ok(isTransientError(withCode('connect ETIMEDOUT', 'ETIMEDOUT')));
  assert.ok(
    isTransientError(
      new Error('getConnection: Connection lost before handshake'),
    ),
  );
  assert.ok(
    isTransientError(new Error('Timed out while waiting for handshake')),
  );
  assert.ok(isTransientError(new Error('Not allowed at this time')));
});

test('treats other errors as permanent', () => {
  assert.ok(
    !isTransientError(
      new Error('All configured authentication methods failed'),
    ),
  );
  assert.ok(!isTransientError(withCode('getaddrinfo ENOTFOUND', 'ENOTFOUND')));
  assert.ok(!isTransientError('ECONNRESET'));
});

test('waits longer before each retry', async () => {
  const times: number[] = [];
  await withRetry(
    async () => {
      times.push(performance.now());
      if (times.length < 4) {
        throw withCode('read ECONNRESET', 'ECONNRESET');
      }
    },
    { retries: 3, delay: 20 },
  );
  const waits = times.slice(1).map((time, index) => time - times[index]!);
  // Delays of 20, 40 and 80 ms with ±25 % randomness
  assert.ok(waits[0]! >= 14 && waits[0]! < 40, `${waits}`);
  assert.ok(waits[1]! >= 29, `${waits}`);
  assert.ok(waits[2]! >= 59, `${waits}`);
});

test('returns the result without retrying after success', async () => {
  let calls = 0;
  const result = await withRetry(
    async () => {
      calls += 1;
      return 'connected';
    },
    { retries: 3, delay: 1 },
  );
  assert.equal(result, 'connected');
  assert.equal(calls, 1);
});
