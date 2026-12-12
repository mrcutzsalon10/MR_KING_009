
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false }));

const ADMIN_USERNAME =
  process.env.ADMIN_USERNAME || "MR_NATHANI_009";

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (!ADMIN_PASSWORD || !SESSION_SECRET) {
  throw new Error(
    "Set ADMIN_PASSWORD and SESSION_SECRET in environment variables."
  );
}

const db = new Database(
  process.env.DB_PATH || path.join(__dirname, "mrking.db")
);

db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  download_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Coming Soon',
  downloads INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

const defaults = {
  siteName: "MR_KING_009",
  companyName: "NATHANI EMPIRE"
};

const insertSetting = db.prepare(
  "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)"
);

for (const [key, value] of Object.entries(defaults)) {
  insertSetting.run(key, value);
}

function getSettings() {
  return Object.fromEntries(
    db.prepare("SELECT key, value FROM settings").all()
      .map(row => [row.key, row.value])
  );
}

app.use(session({
  name: "mrking.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 4
  }
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false
});

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.isAdmin) {
    return res.status(401).json({
      error: "Please login first."
    });
  }
  next();
}

// PUBLIC WEBSITE API

app.get("/api/settings", (req, res) => {
  res.json(getSettings());
});

app.get("/api/games", (req, res) => {
  const games = db.prepare(`
    SELECT id, name, download_url AS downloadUrl,
    status, downloads FROM games ORDER BY id DESC
  `).all();

  res.json(games);
});

app.get("/api/updates", (req, res) => {
  res.json(db.prepare(`
    SELECT id, text, created_at AS createdAt
    FROM updates ORDER BY id DESC LIMIT 30
  `).all());
});

// ADMIN LOGIN

app.post("/api/admin/login", loginLimiter, async (req, res) => {
  const { username, password } = req.body || {};

  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    username !== ADMIN_USERNAME ||
    password.length > 200 ||
    !(await bcrypt.compare(
      password,
      await bcrypt.hash(ADMIN_PASSWORD, 12)
    ))
  ) {
    return res.status(401).json({
      error: "Invalid username or password."
    });
  }

  req.session.regenerate(err => {
    if (err) {
      return res.status(500).json({ error: "Login failed." });
    }

    req.session.isAdmin = true;
    req.session.save(err => {
      if (err) {
        return res.status(500).json({ error: "Session failed." });
      }
      res.json({ success: true });
    });
  });
});

app.post("/api/admin/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("mrking.sid");
    res.json({ success: true });
  });
});

// ADMIN DASHBOARD

app.get("/api/admin/stats", requireAdmin, (req, res) => {
  const games = db.prepare(
    "SELECT COUNT(*) AS total FROM games"
  ).get().total;

  const downloads = db.prepare(
    "SELECT COALESCE(SUM(downloads), 0) AS total FROM games"
  ).get().total;

  res.json({ games, downloads });
});

// UPDATE WEBSITE AND COMPANY NAME

app.post("/api/admin/settings", requireAdmin, (req, res) => {
  const { siteName, companyName } = req.body || {};

  const update = db.prepare(`
    INSERT INTO settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  if (typeof siteName === "string") {
    if (!siteName.trim() || siteName.length > 60) {
      return res.status(400).json({ error: "Invalid website name." });
    }
    update.run("siteName", siteName.trim());
  }

  if (typeof companyName === "string") {
    if (!companyName.trim() || companyName.length > 80) {
      return res.status(400).json({ error: "Invalid company name." });
    }
    update.run("companyName", companyName.trim());
  }

  res.json({
    success: true,
    settings: getSettings()
  });
});

// ADD GAME

app.post("/api/admin/games", requireAdmin, (req, res) => {
  const { name, downloadUrl, status } = req.body || {};

  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 100 ||
    typeof downloadUrl !== "string" ||
    typeof status !== "string" ||
    !["Live", "Coming Soon"].includes(status)
  ) {
    return res.status(400).json({ error: "Invalid game details." });
  }

  let url;
  try {
    url = new URL(downloadUrl);
  } catch {
    return res.status(400).json({ error: "Invalid download URL." });
  }

  if (url.protocol !== "https:") {
    return res.status(400).json({ error: "Use an HTTPS download URL." });
  }

  const result = db.prepare(`
    INSERT INTO games (name, download_url, status)
    VALUES (?, ?, ?)
  `).run(name.trim(), url.toString(), status);

  res.json({ success: true, id: result.lastInsertRowid });
});

// DELETE GAME

app.delete("/api/admin/games/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ error: "Invalid game ID." });
  }

  const result = db.prepare(
    "DELETE FROM games WHERE id = ?"
  ).run(id);

  res.json({ success: result.changes > 0 });
});

// PUBLISH UPDATE

app.post("/api/admin/updates", requireAdmin, (req, res) => {
  const { text } = req.body || {};

  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 1000
  ) {
    return res.status(400).json({ error: "Invalid update." });
  }

  const result = db.prepare(
    "INSERT INTO updates (text) VALUES (?)"
  ).run(text.trim());

  res.json({ success: true, id: result.lastInsertRowid });
});

// DELETE UPDATE

app.delete("/api/admin/updates/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ error: "Invalid update ID." });
  }

  const result = db.prepare(
    "DELETE FROM updates WHERE id = ?"
  ).run(id);

  res.json({ success: result.changes > 0 });
});

// WEBSITE FILES

app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "admin.html"));
});

app.use((req, res) => {
  res.status(404).json({ error: "Page not found." });
});

app.listen(PORT, () => {
  console.log(`MR_KING_009 running on port ${PORT}`);
});
