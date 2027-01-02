
const express = require("express");
const session = require("express-session");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const multer = require("multer");

const app = express();
const PORT = process.env.PORT || 3000;

const DATA = path.join(__dirname, "data");
const PUBLIC = path.join(__dirname, "public");
const UPLOADS = path.join(PUBLIC, "uploads");

for (const dir of [DATA, UPLOADS]) {
  fs.mkdirSync(dir, { recursive: true });
}

const FILES = {
  site: path.join(DATA, "site.json"),
  users: path.join(DATA, "users.json"),
  orders: path.join(DATA, "orders.json")
};

const defaults = {
  site: {
    settings: {
      siteName: "MR_KING_009",
      companyName: "NATHANI EMPIRE",
      instagram: "https://www.instagram.com/MR_NATHANI_009/",
      paymentQr: "",
      paymentNote: "Pay using the QR code and submit your UTR/reference number."
    },
    games: [
      {
        id: 1,
        title: "EMPIRE INDIA",
        status: "COMING SOON",
        type: "FREE",
        price: 0,
        genre: "Open-world life simulator",
        description: "Explore Maharaj City and create your own story.",
        downloadFile: "",
        downloadName: ""
      }
    ],
    updates: []
  },
  users: [],
  orders: []
};

function read(key) {
  try {
    return JSON.parse(fs.readFileSync(FILES[key], "utf8"));
  } catch {
    return JSON.parse(JSON.stringify(defaults[key]));
  }
}

function write(key, data) {
  const temp = FILES[key] + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(data, null, 2));
  fs.renameSync(temp, FILES[key]);
}

for (const key of Object.keys(FILES)) {
  if (!fs.existsSync(FILES[key])) {
    write(key, defaults[key]);
  }
}

const ADMIN_USER = process.env.ADMIN_USER;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (!ADMIN_USER || !ADMIN_PASSWORD || !SESSION_SECRET) {
  console.warn("Set ADMIN_USER, ADMIN_PASSWORD and SESSION_SECRET.");
}

app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
  name: "mrking.sid",
  secret: SESSION_SECRET || "development-only-change-this-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 4 * 60 * 60 * 1000
  }
}));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, crypto.randomUUID() + ext);
  }
});

const apkUpload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    cb(null, path.extname(file.originalname).toLowerCase() === ".apk");
  }
});

const imageUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    cb(null, ["image/png", "image/jpeg", "image/webp"].includes(file.mimetype));
  }
});

const adminOnly = (req, res, next) => {
  if (req.session && req.session.admin) return next();
  return res.status(401).json({ error: "Admin login required." });
};

const userOnly = (req, res, next) => {
  if (req.session && req.session.userId) return next();
  return res.status(401).json({ error: "Please login first." });
};

function safeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email || "",
    phone: user.phone || ""
  };
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validPhone(phone) {
  return /^\+?[0-9]{10,15}$/.test(phone);
}

// PUBLIC WEBSITE DATA
app.get("/api/site", (req, res) => {
  const data = read("site");

  res.json({
    settings: data.settings,
    games: data.games.map(g => ({
      ...g,
      downloadFile: undefined
    })),
    updates: data.updates
  });
});

// GAMER REGISTRATION
app.post("/api/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim().slice(0, 60);
    const email = String(req.body.email || "").trim().toLowerCase();
    const phone = String(req.body.phone || "").trim();
    const password = String(req.body.password || "");

    if (!name || password.length < 8) {
      return res.status(400).json({
        error: "Enter your name and a password of at least 8 characters."
      });
    }

    if (!email && !phone) {
      return res.status(400).json({
        error: "Enter an email address or mobile number."
      });
    }

    if (email && !validEmail(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }

    if (phone && !validPhone(phone)) {
      return res.status(400).json({ error: "Enter a valid mobile number." });
    }

    const users = read("users");

    if (users.some(u =>
      (email && u.email === email) ||
      (phone && u.phone === phone)
    )) {
      return res.status(409).json({
        error: "This email or mobile number is already registered."
      });
    }

    const user = {
      id: crypto.randomUUID(),
      name,
      email,
      phone,
      passwordHash: await bcrypt.hash(password, 12),
      createdAt: new Date().toISOString()
    };

    users.push(user);
    write("users", users);

    req.session.userId = user.id;

    res.json({
      ok: true,
      user: safeUser(user)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Registration failed." });
  }
});

// GAMER LOGIN
app.post("/api/login", async (req, res) => {
  try {
    const identity = String(req.body.identity || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const users = read("users");

    const user = users.find(u =>
      u.email === identity ||
      u.phone === identity
    );

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({
        error: "Incorrect login details."
      });
    }

    req.session.userId = user.id;

    res.json({
      ok: true,
      user: safeUser(user)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Login failed." });
  }
});

// CURRENT GAMER
app.get("/api/me", userOnly, (req, res) => {
  const user = read("users").find(
    u => u.id === req.session.userId
  );

  if (!user) {
    return res.status(404).json({ error: "Account not found." });
  }

  res.json({ user: safeUser(user) });
});

// GAMER LOGOUT
app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});

// GAMER PURCHASE HISTORY
app.get("/api/my-orders", userOnly, (req, res) => {
  const orders = read("orders")
    .filter(o => o.userId === req.session.userId)
    .map(({ userId, ...order }) => order);

  res.json({ orders });
});

// SUBMIT PAYMENT
app.post("/api/orders", userOnly, (req, res) => {
  const gameId = Number(req.body.gameId);
  const utr = String(req.body.utr || "").trim();

  if (!utr || utr.length < 6 || utr.length > 40) {
    return res.status(400).json({
      error: "Enter a valid UTR/reference number."
    });
  }

  const site = read("site");
  const game = site.games.find(g => g.id === gameId);

  if (!game || game.status !== "AVAILABLE") {
    return res.status(404).json({
      error: "This game is not available yet."
    });
  }

  if (game.type !== "PAID" || Number(game.price) <= 0) {
    return res.status(400).json({
      error: "This game does not require payment."
    });
  }

  if (!site.settings.paymentQr) {
    return res.status(400).json({
      error: "Payment QR has not been configured yet."
    });
  }

  const orders = read("orders");

  if (orders.some(o => o.utr.toLowerCase() === utr.toLowerCase())) {
    return res.status(409).json({
      error: "This payment reference has already been submitted."
    });
  }

  const order = {
    id: crypto.randomUUID(),
    userId: req.session.userId,
    gameId,
    gameTitle: game.title,
    amount: Number(game.price),
    utr,
    status: "PENDING",
    createdAt: new Date().toISOString()
  };

  orders.push(order);
  write("orders", orders);

  res.json({
    ok: true,
    message: "Payment submitted for manual verification.",
    orderId: order.id
  });
});

// ADMIN LOGIN
app.post("/api/admin/login", (req, res) => {
  if (!ADMIN_USER || !ADMIN_PASSWORD) {
    return res.status(503).json({
      error: "Admin credentials are not configured."
    });
  }

  if (
    req.body.username !== ADMIN_USER ||
    req.body.password !== ADMIN_PASSWORD
  ) {
    return res.status(401).json({
      error: "Incorrect admin username or password."
    });
  }

  req.session.admin = true;
  res.json({ ok: true });
});

// ADMIN LOGOUT
app.post("/api/admin/logout", adminOnly, (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});

// ADMIN ORDERS
app.get("/api/admin/orders", adminOnly, (req, res) => {
  res.json({ orders: read("orders") });
});

// APPROVE OR REJECT ORDER
app.put("/api/admin/orders/:id", adminOnly, (req, res) => {
  const status = String(req.body.status || "").toUpperCase();

  if (!["APPROVED", "REJECTED"].includes(status)) {
    return res.status(400).json({
      error: "Invalid order status."
    });
  }

  const orders = read("orders");
  const order = orders.find(o => o.id === req.params.id);

  if (!order) {
    return res.status(404).json({ error: "Order not found." });
  }

  order.status = status;
  order.reviewedAt = new Date().toISOString();

  write("orders", orders);
  res.json({ ok: true });
});

// ADMIN WEBSITE SETTINGS
app.put("/api/admin/site", adminOnly, (req, res) => {
  const data = read("site");
  const v = req.body.settings || req.body;

  data.settings = {
    ...data.settings,
    siteName: String(v.siteName || "MR_KING_009").slice(0, 60),
    companyName: String(v.companyName || "NATHANI EMPIRE").slice(0, 60),
    instagram: String(v.instagram || "").slice(0, 300),
    paymentNote: String(
      v.paymentNote || data.settings.paymentNote || ""
    ).slice(0, 300)
  };

  write("site", data);
  res.json({ ok: true });
});

// ADMIN PAYMENT QR UPLOAD
app.post(
  "/api/admin/qr",
  adminOnly,
  imageUpload.single("qr"),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: "Upload a PNG, JPG or WEBP QR image."
      });
    }

    const data = read("site");
    data.settings.paymentQr = "/uploads/" + req.file.filename;
    write("site", data);

    res.json({
      ok: true,
      paymentQr: data.settings.paymentQr
    });
  }
);

// ADMIN GAME MANAGEMENT
app.put("/api/admin/games", adminOnly, (req, res) => {
  if (!Array.isArray(req.body.games)) {
    return res.status(400).json({
      error: "Invalid games list."
    });
  }

  const games = req.body.games.slice(0, 100).map((g, i) => ({
    id: Number(g.id) || i + 1,
    title: String(g.title || "Untitled").slice(0, 80),
    status: [
      "COMING SOON",
      "IN DEVELOPMENT",
      "AVAILABLE"
    ].includes(g.status) ? g.status : "IN DEVELOPMENT",
    type: g.type === "PAID" ? "PAID" : "FREE",
    price: g.type === "PAID"
      ? Math.max(1, Number(g.price) || 1)
      : 0,
    genre: String(g.genre || "").slice(0, 100),
    description: String(g.description || "").slice(0, 500),
    downloadFile: String(g.downloadFile || "").slice(0, 200),
    downloadName: String(g.downloadName || "").slice(0, 120)
  }));

  const data = read("site");
  data.games = games;
  write("site", data);

  res.json({ ok: true });
});

// ADMIN APK UPLOAD
app.post(
  "/api/admin/games/:id/apk",
  adminOnly,
  apkUpload.single("apk"),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: "Upload a valid APK file."
      });
    }

    const data = read("site");
    const game = data.games.find(
      g => g.id === Number(req.params.id)
    );

    if (!game) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ error: "Game not found." });
    }

    game.downloadFile = req.file.filename;
    game.downloadName = path.basename(req.file.originalname);

    write("site", data);

    res.json({
      ok: true,
      downloadName: game.downloadName
    });
  }
);

// SECURE GAME DOWNLOAD
app.get("/api/download/:id", (req, res) => {
  const data = read("site");
  const game = data.games.find(
    g => g.id === Number(req.params.id)
  );

  if (!game || game.status !== "AVAILABLE" || !game.downloadFile) {
    return res.status(404).send("Game download is not available.");
  }

  if (game.type === "PAID") {
    if (!req.session.userId) {
      return res.status(401).send("Please login to download this game.");
    }

    const approved = read("orders").some(o =>
      o.userId === req.session.userId &&
      o.gameId === game.id &&
      o.status === "APPROVED"
    );

    if (!approved) {
      return res.status(403).send(
        "Payment approval is required before download."
      );
    }
  }

  const filename = path.basename(game.downloadFile);
  const filePath = path.join(UPLOADS, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send("Game file not found.");
  }

  res.download(
    filePath,
    game.downloadName || game.title + ".apk"
  );
});

// ADMIN WEBSITE UPDATES
app.put("/api/admin/updates", adminOnly, (req, res) => {
  if (!Array.isArray(req.body.updates)) {
    return res.status(400).json({
      error: "Invalid updates list."
    });
  }

  const data = read("site");

  data.updates = req.body.updates.slice(0, 100).map((u, i) => ({
    id: i + 1,
    date: String(u.date || "").slice(0, 30),
    title: String(u.title || "Update").slice(0, 100),
    body: String(u.body || u.description || "").slice(0, 1000)
  }));

  write("site", data);
  res.json({ ok: true });
});

// STATIC WEBSITE
app.use(express.static(PUBLIC));

app.get("/admin", (req, res) => {
  res.sendFile(path.join(PUBLIC, "admin.html"));
});

app.get("*", (req, res) => {
  res.sendFile(path.join(PUBLIC, "index.html"));
});

// ERROR HANDLER
app.use((err, req, res, next) => {
  console.error(err);

  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      error: "Upload error: " + err.message
    });
  }

  res.status(500).json({
    error: "Internal server error."
  });
});

app.listen(PORT, () => {
  console.log("MR_KING_009 running on port " + PORT);
});
