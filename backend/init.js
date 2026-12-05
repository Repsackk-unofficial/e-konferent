import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';
const db = new pg.Pool({

    connectionString: process.env.DATABASE_URL,
    ssl: {

        rejectUnauthorized: process.env.DB_SSL_VERIFY !== 'false'
    }
});
try {


    if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12)
        throw Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters)');

    await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));

    await db.query("INSERT INTO users(email,password_hash,name,role) VALUES($1,$2,'Administrator','admin') ON CONFLICT(email) DO NOTHING", [process.env.ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(process.env.ADMIN_PASSWORD, 12)]);

    await db.query(await readFile(new URL('./migrate.sql', import.meta.url), 'utf8'));
    console.log('Database ready');

}
finally {


    await db.end();

}
