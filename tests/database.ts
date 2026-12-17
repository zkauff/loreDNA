import { randomUUID } from 'node:crypto';
import { createConnection, type Connection } from 'mariadb';
import { connector, type Connect } from '../server/database';

const port = Number(process.env.LOREDNA_TEST_DB_PORT);
/** Storage tests need a server; `npm run test:db` starts a disposable one. */
export const hasDatabase = port > 0;

export interface TestDatabase { admin: Connection; connect: Connect; drop(): Promise<void> }

/** A new, uniquely named database, so a test can never touch an author's library. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const config = { host: '127.0.0.1', port, user: 'root', password: 'loredna-test' };
  const database = `loredna_test_${randomUUID().replaceAll('-', '')}`;
  const admin = await createConnection(config);
  await admin.query(`CREATE DATABASE ${database}`);
  await admin.query(`USE ${database}`);
  return {
    admin, connect: connector(() => ({ ...config, database })),
    drop: async () => { await admin.query(`DROP DATABASE ${database}`); await admin.end(); },
  };
}
