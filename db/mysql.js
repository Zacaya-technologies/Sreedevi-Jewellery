
const mysql = require('mysql2/promise');

require('dotenv').config();

if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing in environment variables');
}

const dbUrl = new URL(process.env.DATABASE_URL);

const pool = mysql.createPool({
    host: dbUrl.hostname,
    port: Number(dbUrl.port || 3306),
    user: decodeURIComponent(dbUrl.username),
    password: decodeURIComponent(dbUrl.password),
    database: dbUrl.pathname.replace(/^\//, ''),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true
});

async function testConnection() {
    const connection = await pool.getConnection();

    try {
        await connection.query('SELECT 1');
        console.log('Hostinger MySQL connected successfully');
    } finally {
        connection.release();
    }
}

module.exports = {
    pool,
    testConnection
};
