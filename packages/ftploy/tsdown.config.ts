import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts'],
  platform: 'node',
  fixedExtension: false,
  dts: true,
  // The shared core is not published, so it is bundled into the package
  noExternal: ['ploy-core'],
});
