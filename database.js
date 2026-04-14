const sqlite3 = require('sqlite3').verbose();
const path = require('path');

let db;

function initDb() {
  const dbPath = path.join(__dirname, '..', 'alliance.db');
  db = new sqlite3.Database(dbPath);

  return new Promise((resolve, reject) => {
    db.serialize(() => {
      // Alliances
      db.run(`
        CREATE TABLE IF NOT EXISTS alliances (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            type TEXT DEFAULT 'corporate',
            total_budget REAL NOT NULL,
            remaining_budget REAL NOT NULL,
            status TEXT DEFAULT 'active'
        )
      `);

      // Alliance Members
      db.run(`
        CREATE TABLE IF NOT EXISTS alliance_members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            alliance_id TEXT NOT NULL,
            entity_id INTEGER NOT NULL,
            role TEXT DEFAULT 'member'
        )
      `);

      // Alliance Messages (Chat)
      db.run(`
        CREATE TABLE IF NOT EXISTS alliance_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            alliance_id TEXT NOT NULL,
            sender_user_id INTEGER NOT NULL,
            sender_company_id INTEGER NOT NULL,
            message TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Companies Proxy
      db.run(`
        CREATE TABLE IF NOT EXISTS companies (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL
        )
      `);

      // Users Proxy
      db.run(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            full_name TEXT NOT NULL
        )
      `);

      // Seed
      db.run("INSERT OR IGNORE INTO companies (id, name) VALUES (101, 'Amazon Transit Logistics')");
      db.run("INSERT OR IGNORE INTO users (id, full_name) VALUES (1, 'Admin User')");
      db.run("INSERT OR IGNORE INTO alliances (id, name, total_budget, remaining_budget) VALUES ('AL-999', 'National Delivery Grid Phase 1', 1500000, 1500000)");
      db.run("INSERT OR IGNORE INTO alliance_members (alliance_id, entity_id, role) VALUES ('AL-999', 101, 'lead')");

      resolve(db);
    });
  });
}

const dbWrapper = {
  get: (sql, params = []) => new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
  }),
  all: (sql, params = []) => new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
  }),
  run: (sql, params = []) => new Promise((resolve, reject) => {
    db.run(sql, params, function(err) { err ? reject(err) : resolve(this); });
  })
};

module.exports = { initDb, getDb: () => dbWrapper };
