
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.join(__dirname, '..', 'data', 'shreedevi.db');
const outputPath = path.join(__dirname, '..', 'data', 'sqlite-export.json');

if (!fs.existsSync(dbPath)) {
    throw new Error('SQLite database file not found: ' + dbPath);
}

const db = new DatabaseSync(dbPath, { readOnly: true });

try {
    const tables = db.prepare(`
        SELECT name, sql
        FROM sqlite_master
        WHERE type = 'table'
        AND name NOT LIKE 'sqlite_%'
        ORDER BY name
    `).all();

    const exportData = {
        exportedAt: new Date().toISOString(),
        tables: {}
    };

    for (const table of tables) {
        const safeName = table.name.replace(/"/g, '""');

        const rows = db.prepare(
            `SELECT * FROM "${safeName}"`
        ).all();

        exportData.tables[table.name] = {
            schema: table.sql,
            rows: rows
        };

        console.log(`${table.name}: ${rows.length} records`);
    }

    fs.writeFileSync(
        outputPath,
        JSON.stringify(exportData, null, 2),
        'utf8'
    );

    console.log('\nSQLite export completed successfully!');
    console.log('Export file:', outputPath);
} finally {
    db.close();
}
