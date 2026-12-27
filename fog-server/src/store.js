/*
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
    list(limit = 50, type = "", source = "") {
      // Un filtre PC regroupe les objets du poste, chaque trace garde sa source.
      const stmt = db.prepare(`SELECT * FROM events
        WHERE (? = '' OR type = ?)
          AND (? = '' OR json_extract(detail, '$.source') = ?
            OR (? = 'PC 1' AND json_extract(detail, '$.source') IN ('P1','P2'))
            OR (? = 'PC 2' AND json_extract(detail, '$.source') = 'Acces'))
        ORDER BY id DESC LIMIT ?`);
      stmt.bind([type, type, source, source, source, source, limit]);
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
*/


const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const initSqlJs = require("sql.js");

async function createStore(filename) {

    const SQL = await initSqlJs();

    const db =
        filename !== ":memory:" && fs.existsSync(filename)
            ? new SQL.Database(fs.readFileSync(filename))
            : new SQL.Database();

    db.run(`
        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            time TEXT NOT NULL,
            type TEXT NOT NULL,
            message TEXT NOT NULL,
            detail TEXT NOT NULL
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS outbox (
            event_id TEXT PRIMARY KEY,
            payload TEXT NOT NULL,
            attempts INTEGER DEFAULT 0,
            next_attempt INTEGER DEFAULT 0,
            sent_at TEXT
        )
    `);

    function flush() {

        if (filename === ":memory:") return;

        fs.mkdirSync(path.dirname(filename), {
            recursive: true
        });

        fs.writeFileSync(
            filename + ".tmp",
            Buffer.from(db.export())
        );

        fs.renameSync(filename + ".tmp", filename);
    }

    function add(type, message, detail = {}) {

        const timestamp = new Date().toISOString();
        const eventId = crypto.randomUUID();

        const payload = {
            eventId,
            timestamp,
            source: detail.source || "Fog",
            category: type,
            status: detail.result || "OK",
            message,
            ...detail.cloudData
        };

        db.run(
            `INSERT INTO events(time,type,message,detail)
             VALUES (?,?,?,?)`,
            [
                timestamp,
                type,
                message,
                JSON.stringify(detail)
            ]
        );

        db.run(
            `INSERT INTO outbox(event_id,payload,next_attempt)
             VALUES (?,?,?)`,
            [
                eventId,
                JSON.stringify(payload),
                Date.now()
            ]
        );

        flush();

        return eventId;
    }

    function pending(limit = 50) {

        const stmt = db.prepare(`
            SELECT event_id,payload,attempts
            FROM outbox
            WHERE sent_at IS NULL
              AND next_attempt <= ?
            ORDER BY next_attempt ASC
            LIMIT ?
        `);

        stmt.bind([Date.now(), limit]);

        const rows = [];

        while (stmt.step()) {

            const row = stmt.getAsObject();

            rows.push({
                ...row,
                payload: JSON.parse(row.payload)
            });
        }

        stmt.free();

        return rows;
    }

    function markSent(eventId) {

        db.run(
            `UPDATE outbox
             SET sent_at = ?
             WHERE event_id = ?`,
            [new Date().toISOString(), eventId]
        );

        flush();
    }

    function markFailed(eventId) {

        db.run(
            `UPDATE outbox
             SET attempts = attempts + 1,
                 next_attempt = ?
             WHERE event_id = ?`,
            [
                Date.now() + 1000,
                eventId
            ]
        );

        flush();
    }

    function list(limit = 50, type = "", source = "") {

        const stmt = db.prepare(`
            SELECT * FROM events
            WHERE (? = '' OR type = ?)
              AND (? = '' OR json_extract(detail,'$.source') = ?
                OR (? = 'PC 1' AND json_extract(detail,'$.source') IN ('P1','P2'))
                OR (? = 'PC 2' AND json_extract(detail,'$.source') = 'Acces'))
            ORDER BY id DESC
            LIMIT ?
        `);

        stmt.bind([
            type, type,
            source, source, source, source,
            limit
        ]);

        const rows = [];

        while (stmt.step()) {

            const row = stmt.getAsObject();

            rows.push({
                ...row,
                detail: JSON.parse(row.detail)
            });
        }

        stmt.free();

        return rows;
    }

    return {
        add,
        list,
        pending,
        markSent,
        markFailed,

        close() {
            flush();
            db.close();
        }
    };
}

module.exports = { createStore };
