import { defineConfig } from 'tsup';

export default defineConfig({
  // migrate runs before the server starts in production (see Dockerfile)
  entry: { index: 'src/index.ts', migrate: '../../scripts/migrate.ts' },
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  // The shared workspace package ships TS source, so bundle it in; npm deps stay external.
  noExternal: [/^@vocab-coach\//],
});
