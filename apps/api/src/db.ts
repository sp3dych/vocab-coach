import pg from 'pg';
import { env } from './env';

// Return timestamptz columns as ISO 8601 strings, matching WordRow.created_at.
const TIMESTAMPTZ_OID = 1184;
pg.types.setTypeParser(TIMESTAMPTZ_OID, (value) => new Date(value).toISOString());

export const pool = new pg.Pool({ connectionString: env.databaseUrl });
