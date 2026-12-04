import 'dotenv/config';
import pg from 'pg';
import { readFile } from 'node:fs/promises';

const db = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});
try {
    await db.query(await readFile(new URL('./migrate.sql', import.meta.url), 'utf8'));
    if (process.argv.includes('--demo')) {
        await db.query(await readFile(new URL('./seed.sql', import.meta.url), 'utf8'));
    }
    console.log('Aktualizacja bazy zakończona.');
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
} finally {
    await db.end();
}
