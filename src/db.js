// 資料庫：Cloudflare D1 (SQLite)。第一次執行時自動建表。

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY,
    name TEXT,
    reminders INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS glucose (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    slot TEXT NOT NULL,
    value INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS glucose_user_date ON glucose(user_id, date)`,
  `CREATE TABLE IF NOT EXISTS meals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    meal TEXT NOT NULL,
    description TEXT NOT NULL,
    portion TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS meals_user_date ON meals(user_id, date)`,
  `CREATE TABLE IF NOT EXISTS meds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    meal TEXT NOT NULL,
    name TEXT NOT NULL,
    count REAL NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS meds_user_date ON meds(user_id, date)`,
  `CREATE TABLE IF NOT EXISTS exercise (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    meal TEXT NOT NULL,
    kind TEXT NOT NULL,
    minutes INTEGER,
    note TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS exercise_user_date ON exercise(user_id, date)`,
  `CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    kind TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS notes_user_date ON notes(user_id, date)`,
  `CREATE TABLE IF NOT EXISTS pending (
    user_id TEXT PRIMARY KEY,
    state TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS reminders_sent (
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    key TEXT NOT NULL,
    PRIMARY KEY (user_id, date, key)
  )`,
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`,
];

const ready = new WeakSet();
export async function ensureSchema(db) {
  if (ready.has(db)) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  ready.add(db);
}

const PENDING_TTL_MS = 30 * 60_000;

export function makeDb(db, clock = Date.now) {
  const all = async (sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;
  const first = (sql, ...args) => db.prepare(sql).bind(...args).first();
  const run = (sql, ...args) => db.prepare(sql).bind(...args).run();
  const insertId = async (sql, ...args) => (await run(sql, ...args)).meta.last_row_id;

  return {
    raw: db,
    async upsertUser(userId, name) {
      await run(
        `INSERT INTO users (user_id, name, created_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET active = 1, name = COALESCE(excluded.name, users.name)`,
        userId, name ?? null, clock(),
      );
    },
    async ensureUser(userId) {
      await run(`INSERT OR IGNORE INTO users (user_id, created_at) VALUES (?, ?)`, userId, clock());
    },
    deactivateUser: (userId) => run(`UPDATE users SET active = 0 WHERE user_id = ?`, userId),
    setReminders: (userId, on) => run(`UPDATE users SET reminders = ? WHERE user_id = ?`, on ? 1 : 0, userId),
    reminderUsers: () => all(`SELECT user_id FROM users WHERE active = 1 AND reminders = 1`),
    activeUsers: () => all(`SELECT user_id FROM users WHERE active = 1`),

    // 對話中的暫存狀態（例如：已選了「早餐後」，等使用者打數字）
    async getPending(userId) {
      const row = await first(`SELECT state, updated_at FROM pending WHERE user_id = ?`, userId);
      if (!row || clock() - row.updated_at > PENDING_TTL_MS) return null;
      return JSON.parse(row.state);
    },
    setPending: (userId, state) =>
      run(
        `INSERT INTO pending (user_id, state, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
        userId, JSON.stringify(state), clock(),
      ),
    clearPending: (userId) => run(`DELETE FROM pending WHERE user_id = ?`, userId),

    addGlucose: (userId, date, slot, value) =>
      insertId(`INSERT INTO glucose (user_id, date, slot, value, created_at) VALUES (?, ?, ?, ?, ?)`,
        userId, date, slot, value, clock()),
    getGlucose: (userId, id) => first(`SELECT * FROM glucose WHERE id = ? AND user_id = ?`, id, userId),
    setGlucoseSlot: (userId, id, slot) => run(`UPDATE glucose SET slot = ? WHERE id = ? AND user_id = ?`, slot, id, userId),

    addMeal: (userId, date, meal, description, portion) =>
      insertId(`INSERT INTO meals (user_id, date, meal, description, portion, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        userId, date, meal, description, portion, clock()),

    async addMeds(userId, date, meal, items) {
      const ids = [];
      for (const it of items) {
        ids.push(await insertId(`INSERT INTO meds (user_id, date, meal, name, count, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
          userId, date, meal, it.name, it.count, clock()));
      }
      return ids;
    },
    /** 某一餐最近一次記的藥（不含今天） */
    async lastMeds(userId, meal, beforeDate) {
      const row = await first(`SELECT MAX(date) AS d FROM meds WHERE user_id = ? AND meal = ? AND date < ? AND count > 0`, userId, meal, beforeDate);
      if (!row?.d) return [];
      return all(`SELECT name, count FROM meds WHERE user_id = ? AND meal = ? AND date = ? AND count > 0 ORDER BY id`, userId, meal, row.d);
    },
    addExercise: (userId, date, meal, kind, minutes, note) =>
      insertId(`INSERT INTO exercise (user_id, date, meal, kind, minutes, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        userId, date, meal, kind, minutes ?? null, note ?? null, clock()),
    addNote: (userId, date, kind, value) =>
      insertId(`INSERT INTO notes (user_id, date, kind, value, created_at) VALUES (?, ?, ?, ?, ?)`,
        userId, date, kind, String(value), clock()),

    async deleteRecord(userId, table, id) {
      if (!['glucose', 'meals', 'meds', 'exercise', 'notes'].includes(table)) return;
      await run(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`, id, userId);
    },

    /** 一段日期內的所有紀錄 */
    async range(userId, from, to) {
      const q = (t) => all(`SELECT * FROM ${t} WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY created_at`, userId, from, to);
      const [glucose, meals, meds, exercise, notes] = await Promise.all(
        ['glucose', 'meals', 'meds', 'exercise', 'notes'].map(q));
      return { glucose, meals, meds, exercise, notes };
    },

    /** 回傳 true 表示這次是第一次標記（應該發送） */
    async markReminder(userId, date, key) {
      const r = await run(`INSERT OR IGNORE INTO reminders_sent (user_id, date, key) VALUES (?, ?, ?)`, userId, date, key);
      return r.meta.changes > 0;
    },
    pruneReminders: (beforeDate) => run(`DELETE FROM reminders_sent WHERE date < ?`, beforeDate),

    getMeta: async (k) => (await first(`SELECT v FROM meta WHERE k = ?`, k))?.v ?? null,
    setMeta: (k, v) => run(`INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v),
  };
}
