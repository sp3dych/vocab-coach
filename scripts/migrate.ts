/**
 * Applies db/migrations/*.sql in filename order, once each, to the database in DATABASE_URL.
 * Creates that database first if it doesn't exist (e.g. a fresh vocab_coach_dev).
 * Applied files are recorded in the schema_migrations table.
 *
 * A DATABASE_URL already set in the shell wins over .env:
 *   DATABASE_URL=postgres://vocab:vocab@localhost:5432/vocab_coach pnpm db:migrate
 */
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const root = fileURLToPath(new URL('..', import.meta.url));
dotenv.config({ path: `${root}.env`, quiet: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('Missing DATABASE_URL (see .env.example)');

await createDatabaseIfMissing(databaseUrl);

// The Docker image sets MIGRATIONS_DIR, because there this script runs from another folder
const migrationsDir = process.env.MIGRATIONS_DIR || `${root}db/migrations`;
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

async function createDatabaseIfMissing(url: string): Promise<void> {
  // Usually it exists. Hosted databases may not allow connecting to any other one.
  const probe = new pg.Client({ connectionString: url });
  try {
    await probe.connect();
    return;
  } catch (err) {
    if ((err as { code?: string }).code !== '3D000') throw err; // 3D000: database does not exist
  } finally {
    await probe.end().catch(() => {});
  }

  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!name) throw new Error('DATABASE_URL has no database name');

  // Connect to the server's default `postgres` database to check for / create the target.
  target.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: target.toString() });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('select 1 from pg_database where datname = $1', [name]);
    if (rowCount === 0) {
      // Identifiers can't be bound as parameters; quote it instead.
      await admin.query(`create database "${name.replaceAll('"', '""')}"`);
      console.log(`Created database ${name}`);
    }
  } finally {
    await admin.end();
  }
}
