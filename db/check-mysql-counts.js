require('dotenv').config();
const mysql = require('mysql2/promise');

async function check() {
    const u = new URL(process.env.DATABASE_URL);

    const db = await mysql.createConnection({
        host: u.hostname,
        port: Number(u.port || 3306),
        user: decodeURIComponent(u.username),
        password: decodeURIComponent(u.password),
        database: decodeURIComponent(u.pathname.slice(1))
    });

    const [tables] = await db.query('SHOW TABLES');

    for (const row of tables) {
        const table = Object.values(row)[0];
        const [result] = await db.query(
            'SELECT COUNT(*) AS total FROM ??',
            [table]
        );

        console.log(`${table}: ${result[0].total}`);
    }

    await db.end();
}

check().catch(console.error);