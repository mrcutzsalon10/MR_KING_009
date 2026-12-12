const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("trust proxy", 1);

app.use(helmet({
  contentSecurityPolicy: false
}));

app.use(express.json({ limit: "100kb" }));

// REQUIRED ENVIRONMENT SETTINGS
const ADMIN_USERNAME =
  process.env.ADMIN_USERNAME || "MR_NATHANI_009";

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (!ADMIN_PASSWORD || !SESSION_SECRET ||
    SESSION_SECRET.length < 32) {
  throw new Error(
    "Set ADMIN_PASSWORD and a SESSION_SECRET of at least 32 characters."
  );
}

// DATABASE
const DB_PATH =
  process.env.DB_PATH || path.join(__dirname, "mrking.db");

const db = new Database(DB_PATH);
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

const saveSetting = db.prepare(`
  INSERT INTO settings (key, value)
  VALUES (?, ?)
  ON CONFLICT(key) DO UPDATE SET value = excluded.value
`);

saveSetting.run("siteName", "MR_KING_009");
saveSetting.run("companyName", "NATHANI EMPIRE");

function getSettings() {
  return Object.fromEntries(
    db.prepare("SELECT key, value FROM settings")
      .all()
      .map(row => [row.key, row.value])
  );
}

// SESSION
app.use(session({
  name: "mrking.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 4 * 60 * 60 * 1000
  }
}));

// LOGIN RATE LIMIT
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false
});

// ADMIN AUTHENTICATION
function requireAdmin(req, res, next) {
  if (!req.session || req.session.isAdmin !== true) {
    return res.status(401).json({
      error: "Please login first."
    });
  }
  next();
}

function safeEqual(a, b) {
  const hashA = crypto.createHash("sha256")
    .update(a, "utf8").digest();

  const hashB = crypto.createHash("sha256")
    .update(b, "utf8").digest();

  return crypto.timingSafeEqual(hashA, hashB);
}

// PUBLIC SETTINGS
app.get("/api/settings", (req, res) => {
  res.json(getSettings());
});

// PUBLIC GAMES
app.get("/api/games", (req, res) => {
  const games = db.prepare(`
    SELECT id, name,
    download_url AS downloadUrl,
    status, downloads
    FROM games ORDER BY id DESC
  `).all();

  res.json(games);
});

// PUBLIC UPDATES
app.get("/api/updates", (req, res) => {
  const updates = db.prepare(`
    SELECT id, text, created_at AS createdAt
    FROM updates ORDER BY id DESC LIMIT 30
  `).all();

  res.json(updates);
});

// ADMIN LOGIN
app.post(
  "/api/admin/login",
  loginLimiter,
  (req, res) => {
    const { username, password } = req.body || {};

    if (
      typeof username !== "string" ||
      typeof password !== "string" ||
      username.length > 100 ||
      password.length > 200 ||
      !safeEqual(username, ADMIN_USERNAME) ||
      !safeEqual(password, ADMIN_PASSWORD)
    ) {
      return res.status(401).json({
        error: "Invalid username or password."
      });
    }

    req.session.regenerate(err => {
      if (err) {
        return res.status(500).json({
          error: "Unable to create secure session."
        });
      }

      req.session.isAdmin = true;

      req.session.save(err => {
        if (err) {
          return res.status(500).json({
            error: "Unable to save session."
          });
        }

        res.json({ success: true });
      });
    });
  }
);

// ADMIN LOGOUT
app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(err => {
    if (err) {
      return res.status(500).json({
        error: "Logout failed."
      });
    }

    res.clearCookie("mrking.sid");
    res.json({ success: true });
  });
});

// ADMIN DASHBOARD STATS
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
app.post(
  "/api/admin/settings",
  requireAdmin,
  (req, res) => {
    const { siteName, companyName } = req.body || {};

    if (siteName !== undefined) {
      if (
        typeof siteName !== "string" ||
        !siteName.trim() ||
        siteName.length > 60
      ) {
        return res.status(400).json({
          error: "Invalid website name."
        });
      }

      saveSetting.run("siteName", siteName.trim());
    }

    if (companyName !== undefined) {
      if (
        typeof companyName !== "string" ||
        !companyName.trim() ||
        companyName.length > 80
      ) {
        return res.status(400).json({
          error: "Invalid company name."
        });
      }

      saveSetting.run("companyName", companyName.trim());
    }

    res.json({
      success: true,
      settings: getSettings()
    });
  }
);

// ADD GAME
app.post("/api/admin/games", requireAdmin, (req, res) => {
  const { name, downloadUrl, status } = req.body || {};

  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 100 ||
    typeof downloadUrl !== "string" ||
    downloadUrl.length > 2000 ||
    !["Live", "Coming Soon"].includes(status)
  ) {
    return res.status(400).json({
      error: "Invalid game details."
    });
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(downloadUrl);
  } catch {
    return res.status(400).json({
      error: "Invalid download URL."
    });
  }

  if (parsedUrl.protocol !== "https:") {
    return res.status(400).json({
      error: "Download URL must use HTTPS."
    });
  }

  const result = db.prepare(`
    INSERT INTO games (name, download_url, status)
    VALUES (?, ?, ?)
  `).run(name.trim(), parsedUrl.toString(), status);

  res.json({
    success: true,
    id: result.lastInsertRowid
  });
});

// DELETE GAME
app.delete(
  "/api/admin/games/:id",
  requireAdmin,
  (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({
        error: "Invalid game ID."
      });
    }

    const result = db.prepare(
      "DELETE FROM games WHERE id = ?"
    ).run(id);

    res.json({ success: result.changes > 0 });
  }
);

// PUBLISH UPDATE
app.post("/api/admin/updates", requireAdmin, (req, res) => {
  const { text } = req.body || {};

  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 1000
  ) {
    return res.status(400).json({
      error: "Invalid update."
    });
  }

  const result = db.prepare(
    "INSERT INTO updates (text) VALUES (?)"
  ).run(text.trim());

  res.json({
    success: true,
    id: result.lastInsertRowid
  });
});

// DELETE UPDATE
app.delete(
  "/api/admin/updates/:id",
  requireAdmin,
  (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({
        error: "Invalid update ID."
      });
    }

    const result = db.prepare(
      "DELETE FROM updates WHERE id = ?"
    ).run(id);

    res.json({ success: result.changes > 0 });
  }
);

// PROTECT PRIVATE FILES
app.use((req, res, next) => {
  const filename = path.basename(req.path);

  if (
    filename === path.basename(DB_PATH) ||
    [".env", "server.js", "package.json",
     "package-lock.json"].includes(filename) ||
    req.path.includes("/node_modules/") ||
    req.path.includes("/.git/")
  ) {
    return res.sendStatus(404);
  }

  next();
});

// WEBSITE FILES
app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "admin.html"));
});

// 404
app.use((req, res) => {
  res.status(404).json({
    error: "Page not found."
  });
});

app.listen(PORT, () => {
  console.log(`MR_KING_009 running on port ${PORT}`);
});
