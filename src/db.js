const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join('/app/data', 'journal.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS editions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT UNIQUE NOT NULL,
    content_json TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

module.exports = {
  saveEdition: (date, contentObj) => {
    const stmt = db.prepare(`
      INSERT INTO editions (date, content_json) 
      VALUES (?, ?) 
      ON CONFLICT(date) DO UPDATE SET content_json = excluded.content_json
    `);
    stmt.run(date, JSON.stringify(contentObj));
  },
  getEditionByDate: (date) => {
    const row = db.prepare('SELECT * FROM editions WHERE date = ?').get(date);
    return row ? { ...row, content: JSON.parse(row.content_json) } : null;
  },
  getLatestEdition: () => {
    const row = db.prepare('SELECT * FROM editions ORDER BY date DESC LIMIT 1').get();
    return row ? { ...row, content: JSON.parse(row.content_json) } : null;
  }
};
