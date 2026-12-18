/**
 * Applies db/migrations/*.sql in filename order, once each.
 * Applied files are recorded in the schema_migrations table.
 */
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const root = fileURLToPath(new URL('..', import.meta.url));
dotenv.config({ path: `${root}.env`, quiet: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('Missing DATABASE_URL (see .env.example)');

const migrationsDir = `${root}db/migrations`;
const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();

try {
  await client.query(`
    create table if not exists schema_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    )
  `);

  const { rows } = await client.query<{ filename: string }>(
    'select filename from schema_migrations',
  );
  const applied = new Set(rows.map((r) => r.filename));
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
  const pending = files.filter((f) => !applied.has(f));

  if (pending.length === 0) {
    console.log('No pending migrations.');
  }

  for (const file of pending) {
    const sql = await readFile(`${migrationsDir}/${file}`, 'utf8');
    try {
      await client.query('begin');
      await client.query(sql);
      await client.query('insert into schema_migrations (filename) values ($1)', [file]);
      await client.query('commit');
      console.log(`Applied ${file}`);
    } catch (err) {
      await client.query('rollback');
      console.error(`Failed on ${file}`);
      throw err;
    }
  }
} finally {
  await client.end();
}
