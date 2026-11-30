import { pool } from '../db.js';
import { hashPassword } from '../auth/passwords.js';

/**
 * Idempotently create an initial admin account so a fresh deployment can be
 * logged into — the production counterpart to `demo/seed.ts` (which also seeds
 * demo platforms and extra demo accounts). Intended to run on container start,
 * after migrations.
 *
 * Does nothing if ANY user already exists, so it's safe to run on every boot.
 * The password comes from `ADMIN_BOOTSTRAP_PASSWORD` — REQUIRED in production
 * (we refuse a built-in default). The username defaults to "admin"
 * (`ADMIN_BOOTSTRAP_USERNAME` to override). The password is never echoed in
 * production.
 */
export async function bootstrapAdmin(): Promise<void> {
  const existing = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM users');
  if (existing.rows[0].n > 0) {
    console.log('[bootstrap-admin] users already exist — nothing to do.');
    return;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const username = process.env.ADMIN_BOOTSTRAP_USERNAME?.trim() || 'admin';
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD || (isProd ? undefined : 'ChangeMe-Admin1');
  if (!password) {
    throw new Error(
      'ADMIN_BOOTSTRAP_PASSWORD must be set when NODE_ENV=production — ' +
      'refusing to create the initial admin with a built-in default password.',
    );
  }

  const u = await pool.query<{ id: number }>(
    `INSERT INTO users (username, display_name, role) VALUES ($1,$2,'admin') RETURNING id`,
    [username, 'Administrator'],
  );
  await pool.query(
    `INSERT INTO local_credentials (user_id, password_hash) VALUES ($1,$2)`,
    [u.rows[0].id, await hashPassword(password)],
  );

  console.log(isProd
    ? `[bootstrap-admin] created admin "${username}" (password from ADMIN_BOOTSTRAP_PASSWORD) — change it after first login.`
    : `[bootstrap-admin] created admin "${username}"  password: ${password}`);
}

// Run when invoked directly (npm run bootstrap-admin / the container entrypoint).
bootstrapAdmin()
  .then(() => pool.end())
  .catch((e) => {
    console.error('[bootstrap-admin]', e instanceof Error ? e.message : e);
    process.exit(1);
  });
