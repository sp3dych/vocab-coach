import { pool } from '../db';

/** Kept in Postgres, not in memory, so a restart doesn't reset the daily limit. */
export async function countRecentRequests(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    `select count(*)::int as n from explain_requests where created_at > now() - interval '24 hours'`,
  );
  return rows[0]?.n ?? 0;
}

export async function recordRequest(): Promise<void> {
  await pool.query('insert into explain_requests default values');
}
