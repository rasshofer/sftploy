import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const manifest = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../${name}/package.json`, import.meta.url),
      'utf8',
    ),
  ) as { dependencies: Record<string, string> };

// The core is bundled into the published packages, which therefore have to
// declare its dependencies themselves
for (const name of ['sftploy', 'ftploy']) {
  test(`${name} declares the dependencies of the core`, () => {
    const { dependencies } = manifest(name);
    for (const [dependency, version] of Object.entries(
      manifest('core').dependencies,
    )) {
      assert.equal(dependencies[dependency], version, dependency);
    }
  });
}
