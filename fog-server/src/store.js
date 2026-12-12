const fs = require("node:fs");
const path = require("node:path");
const initSqlJs = require("sql.js");

async function createStore(filename) {
  const SQL = await initSqlJs();
  const db =
    filename !== ":memory:" && fs.existsSync(filename)
      ? new SQL.Database(fs.readFileSync(filename))
      : new SQL.Database();
  db.run(
    "CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, time TEXT NOT NULL, type TEXT NOT NULL, message TEXT NOT NULL, detail TEXT NOT NULL)",
  );
  function flush() {
    if (filename === ":memory:") return;
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename + ".tmp", Buffer.from(db.export()));
    fs.renameSync(filename + ".tmp", filename);
  }
  return {
    add(type, message, detail = {}) {
      db.run("INSERT INTO events(time,type,message,detail) VALUES (?,?,?,?)", [
        new Date().toISOString(),
        type,
        message,
        JSON.stringify(detail),
      ]);
      flush();
    },
    list(limit = 50) {
      const stmt = db.prepare("SELECT * FROM events ORDER BY id DESC LIMIT ?");
      stmt.bind([limit]);
      const rows = [];
      while (stmt.step()) {
        const row = stmt.getAsObject();
        rows.push({ ...row, detail: JSON.parse(row.detail) });
      }
      stmt.free();
      return rows;
    },
    close() {
      flush();
      db.close();
    },
  };
}
module.exports = { createStore };
