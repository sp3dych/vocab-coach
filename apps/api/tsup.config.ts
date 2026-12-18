import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  // The shared workspace package ships TS source, so bundle it in; npm deps stay external.
  noExternal: [/^@vocab-coach\//],
});
