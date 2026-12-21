
require('dotenv').config();

const { testConnection, pool } = require('./mysql');

async function runTest() {
    try {
        await testConnection();
        console.log('MySQL connection test: SUCCESS');
    } catch (error) {
        console.error('MySQL connection test: FAILED');
        console.error(error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

runTest();
