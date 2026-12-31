
require("dotenv").config();

const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL ||
    !process.env.ADMIN_USERNAME ||
    !process.env.ADMIN_PASSWORD ||
    !process.env.SESSION_SECRET) {
  console.error("Missing required environment variables.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

app.use(helmet({
  contentSecurityPolicy: false
}));

app.use(express.json({ limit: "1mb" }));

app.use(session({
  store: new PgSession({
    pool,
    tableName: "session"
  }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false
});

function adminOnly(req, res, next) {
  if (!req.session.admin) {
    return res.status(401).json({ error: "Admin login required" });
  }
  next();
}

function clean(value, max = 300) {
  return String(value || "").trim().slice(0, max);
}

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS games (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      download_url TEXT DEFAULT '',
      status TEXT DEFAULT 'Coming Soon',
      price_type TEXT DEFAULT 'Free',
      price NUMERIC DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS updates (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS admins (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL
    );
  `);

  const defaults = {
    siteName: "MR_KING_009",
    companyName: "NATHANI EMPIRE",
    logoUrl: "/assets/mr-king-009-logo.png",
    instagram: "https://www.instagram.com/MR_NATHANI_009/"
  };

  for (const [key, value] of Object.entries(defaults)) {
    await pool.query(
      "INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING",
      [key, value]
    );
  }

  const admin = await pool.query(
    "SELECT id FROM admins WHERE username=$1",
    [process.env.ADMIN_USERNAME]
  );

  if (!admin.rowCount) {
    const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await pool.query(
      "INSERT INTO admins(username,password_hash) VALUES($1,$2)",
      [process.env.ADMIN_USERNAME, hash]
    );
  }
}

app.get("/api/settings", async (req, res) => {
  try {
    const result = await pool.query("SELECT key,value FROM settings");
    const settings = {};
    result.rows.forEach(row => settings[row.key] = row.value);
    res.json(settings);
  } catch {
    res.status(500).json({ error: "Settings load failed" });
  }
});

app.get("/api/games", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM games ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch {
    res.status(500).json({ error: "Games load failed" });
  }
});

app.get("/api/updates", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM updates ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch {
    res.status(500).json({ error: "Updates load failed" });
  }
});

app.post("/api/admin/login", loginLimiter, async (req, res) => {
  try {
    const username = clean(req.body.username, 100);
    const password = String(req.body.password || "");

    const result = await pool.query(
      "SELECT * FROM admins WHERE username=$1",
      [username]
    );

    if (!result.rowCount ||
        !await bcrypt.compare(password, result.rows[0].password_hash)) {
      return res.status(401).json({ error: "Invalid login details" });
    }

    req.session.admin = username;
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Login failed" });
  }
});

app.post("/api/admin/logout", adminOnly, (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

app.get("/api/admin/stats", adminOnly, async (req, res) => {
  const games = await pool.query("SELECT COUNT(*) FROM games");
  const updates = await pool.query("SELECT COUNT(*) FROM updates");

  res.json({
    games: Number(games.rows[0].count),
    updates: Number(updates.rows[0].count)
  });
});

app.post("/api/admin/settings", adminOnly, async (req, res) => {
  try {
    const allowed = ["siteName", "companyName", "logoUrl", "instagram"];

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        const value = clean(req.body[key], 500);

        if (key === "logoUrl" &&
            value &&
            !value.startsWith("/") &&
            !value.startsWith("https://")) {
          return res.status(400).json({
            error: "Logo must be a relative path or HTTPS URL"
          });
        }

        await pool.query(
          "INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2",
          [key, value]
        );
      }
    }

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Settings save failed" });
  }
});

app.post("/api/admin/password", adminOnly, async (req, res) => {
  try {
    const current = String(req.body.currentPassword || "");
    const next = String(req.body.newPassword || "");

    if (next.length < 10) {
      return res.status(400).json({
        error: "New password must be at least 10 characters"
      });
    }

    const result = await pool.query(
      "SELECT password_hash FROM admins WHERE username=$1",
      [req.session.admin]
    );

    if (!await bcrypt.compare(current, result.rows[0].password_hash)) {
      return res.status(401).json({ error: "Current password incorrect" });
    }

    const hash = await bcrypt.hash(next, 12);

    await pool.query(
      "UPDATE admins SET password_hash=$1 WHERE username=$2",
      [hash, req.session.admin]
    );

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Password update failed" });
  }
});

app.post("/api/admin/games", adminOnly, async (req, res) => {
  try {
    const name = clean(req.body.name, 150);
    if (!name) return res.status(400).json({ error: "Game name required" });

    const priceType = req.body.priceType === "Paid" ? "Paid" : "Free";
    const price = priceType === "Paid" ? Number(req.body.price) : 0;

    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: "Invalid price" });
    }

    const result = await pool.query(`
      INSERT INTO games(name,description,image_url,download_url,status,price_type,price)
      VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *
    `, [
      name,
      clean(req.body.description, 2000),
      clean(req.body.imageUrl, 1000),
      clean(req.body.downloadUrl, 1000),
      clean(req.body.status, 50) || "Coming Soon",
      priceType,
      price
    ]);

    res.json(result.rows[0]);
  } catch {
    res.status(500).json({ error: "Game save failed" });
  }
});

app.put("/api/admin/games/:id", adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  const name = clean(req.body.name, 150);
  const priceType = req.body.priceType === "Paid" ? "Paid" : "Free";
  const price = priceType === "Paid" ? Number(req.body.price) : 0;

  if (!Number.isInteger(id) || id < 1 || !name ||
      !Number.isFinite(price) || price < 0) {
    return res.status(400).json({ error: "Invalid game data" });
  }

  const result = await pool.query(`
    UPDATE games SET name=$1,description=$2,image_url=$3,
    download_url=$4,status=$5,price_type=$6,price=$7
    WHERE id=$8 RETURNING *
  `, [
    name,
    clean(req.body.description, 2000),
    clean(req.body.imageUrl, 1000),
    clean(req.body.downloadUrl, 1000),
    clean(req.body.status, 50),
    priceType,
    price,
    id
  ]);

  if (!result.rowCount) return res.status(404).json({ error: "Game not found" });
  res.json(result.rows[0]);
});

app.delete("/api/admin/games/:id", adminOnly, async (req, res) => {
  await pool.query("DELETE FROM games WHERE id=$1", [Number(req.params.id)]);
  res.json({ success: true });
});

app.post("/api/admin/updates", adminOnly, async (req, res) => {
  const title = clean(req.body.title, 200);
  const content = clean(req.body.content, 3000);

  if (!title || !content) {
    return res.status(400).json({ error: "Title and content required" });
  }

  const result = await pool.query(
    "INSERT INTO updates(title,content) VALUES($1,$2) RETURNING *",
    [title, content]
  );

  res.json(result.rows[0]);
});

app.put("/api/admin/updates/:id", adminOnly, async (req, res) => {
  const result = await pool.query(
    "UPDATE updates SET title=$1,content=$2 WHERE id=$3 RETURNING *",
    [
      clean(req.body.title, 200),
      clean(req.body.content, 3000),
      Number(req.params.id)
    ]
  );

  if (!result.rowCount) return res.status(404).json({ error: "Update not found" });
  res.json(result.rows[0]);
});

app.delete("/api/admin/updates/:id", adminOnly, async (req, res) => {
  await pool.query("DELETE FROM updates WHERE id=$1", [Number(req.params.id)]);
  res.json({ success: true });
});

// Only serve intended public files; never expose server.js or database files.
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "admin.html")));
app.get("/admin.html", (req, res) => res.sendFile(path.join(__dirname, "admin.html")));
app.get("/script.js", (req, res) => res.sendFile(path.join(__dirname, "script.js")));
app.get("/style.css", (req, res) => res.sendFile(path.join(__dirname, "style.css")));
app.use("/assets", express.static(path.join(__dirname, "assets")));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

initDB().then(() => {
  app.listen(PORT, () => console.log("MR_KING_009 running on port " + PORT));
}).catch(err => {
  console.error("Database initialization failed:", err);
  process.exit(1);
});
