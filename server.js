import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import fs from "node:fs";
import path from "node:path";

dotenv.config();

const app = express();

const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET || "dev_jwt_secret_change_me";
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:5173";

// ---------- basic middleware ----------
app.use(express.json({ limit: "5mb" }));
app.use(
  cors({
    origin: (origin, cb) => {
      // allow tools like curl/postman (no origin) + localhost frontend
      if (!origin) return cb(null, true);
      if (origin === FRONTEND_ORIGIN) return cb(null, true);
      if (/^http:\/\/localhost:\d+$/.test(origin)) return cb(null, true);
      return cb(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

// ---------- storage (JSON files) ----------
const dataDir = path.join(process.cwd(), "data");
const usersFile = path.join(dataDir, "users.json");
const blocksFile = path.join(dataDir, "blocks.json");
const resourcesFile = path.join(dataDir, "resources.json");
const constellationsFile = path.join(dataDir, "constellations.json");

function ensureDataDir() {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
}

function readJson(filePath, fallback) {
  ensureDataDir();
  if (!fs.existsSync(filePath)) return fallback;
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

function uid(prefix = "") {
  return prefix + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function getUsers() {
  return readJson(usersFile, []);
}
function saveUsers(users) {
  writeJson(usersFile, users);
}

function getBlocks() {
  return readJson(blocksFile, []);
}
function saveBlocks(blocks) {
  writeJson(blocksFile, blocks);
}

function getResources() {
  return readJson(resourcesFile, []);
}
function saveResources(items) {
  writeJson(resourcesFile, items);
}

function getConstellations() {
  return readJson(constellationsFile, []);
}
function saveConstellations(items) {
  writeJson(constellationsFile, items);
}

function toUsername(value) {
  const base = String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 24);
  return base || "user";
}

function ensureUniqueUsername(users, desired, userId = null) {
  const base = toUsername(desired);
  let candidate = base;
  let i = 1;
  while (users.some((u) => u.username === candidate && u.id !== userId)) {
    candidate = `${base}${i}`;
    i += 1;
  }
  return candidate;
}

function ensureUserUnlocks(user) {
  if (!Array.isArray(user.constellationsUnlocked)) {
    user.constellationsUnlocked = [];
  }
  return user.constellationsUnlocked;
}

function slugify(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const DEFAULT_RESOURCES = [
  {
    id: "r_focus-blocks",
    title: "Focus blocks 101",
    subject: "Productivity",
    type: "article",
    level: "beginner",
    tags: ["deep-work", "planning"],
    minutesTotal: 5,
    sessionsCount: 1,
    description:
      "A quick guide on building 25-50 minute focus blocks that actually finish the task.",
    isSystem: true,
    userId: null,
    createdAt: "2025-12-01T10:00:00.000Z",
  },
  {
    id: "r_spaced-repetition",
    title: "Active recall and spaced repetition",
    subject: "Memory",
    type: "video",
    level: "intermediate",
    tags: ["memory", "review"],
    minutesTotal: 12,
    sessionsCount: 1,
    description:
      "Core techniques to remember what you study using active recall and spaced repetition.",
    isSystem: true,
    userId: null,
    createdAt: "2025-12-01T10:00:00.000Z",
  },
  {
    id: "r_weekly-ritual",
    title: "Weekly study review ritual",
    subject: "Planning",
    type: "checklist",
    level: "any",
    tags: ["planning", "review"],
    minutesTotal: 10,
    sessionsCount: 1,
    description:
      "A simple checklist to close each week: review notes, update tasks, plan the next week.",
    isSystem: true,
    userId: null,
    createdAt: "2025-12-01T10:00:00.000Z",
  },
  {
    id: "r_hard-subjects",
    title: "Deep work for hard subjects",
    subject: "Deep work",
    type: "article",
    level: "advanced",
    tags: ["deep-work"],
    minutesTotal: 8,
    sessionsCount: 1,
    description:
      "Break tough topics into multiple sessions without losing the thread.",
    isSystem: true,
    userId: null,
    createdAt: "2025-12-01T10:00:00.000Z",
  },
];

const CONSTELLATION_ANIMALS = [
  "Wolf","Fox","Bear","Lion","Tiger","Eagle","Owl","Whale","Dolphin","Shark",
  "Dragonfly","Butterfly","Rabbit","Deer","Horse","Camel","Elephant","Giraffe","Panda","Koala",
  "Cat","Dog","Hawk","Falcon","Raven","Swan","Peacock","Turtle","Octopus","Crab",
  "Seahorse","Snake","Lizard","Frog","Bee","Ant","Spider","Scorpion","Bull","Ram",
  "Goat","Zebra"
];

const CONSTELLATION_OBJECTS = [
  "Key","Crown","Compass","Lantern","Anchor","Rocket","Telescope","Book","Quill","Hammer",
  "Sword","Shield","Cup","Clock","Map","Bridge","Castle","Tree","Mountain","Wave",
  "Mask","Ring","Gem","Lamp","Camera","Headphones","Plane","Ship","Coin"
];

const CONSTELLATION_MYTHS = [
  "Atlas","Phoenix","Pegasus","Hydra","Orion","Achilles","Athena","Zeus","Hera",
  "Anubis","Ra","Isis","Odin","Thor","Loki","Freya","Hercules"
];

function seedResourcesIfEmpty() {
  const items = getResources();
  if (!Array.isArray(items) || items.length === 0) {
    saveResources(DEFAULT_RESOURCES);
    return DEFAULT_RESOURCES;
  }
  return items;
}

function seedConstellationsIfEmpty() {
  const items = getConstellations();
  if (Array.isArray(items) && items.length > 0) return items;

  const build = (name, category, rarity) => ({
    id: `${category}-${slugify(name)}`,
    name,
    category,
    rarity,
    createdAt: "2025-12-01T10:00:00.000Z",
  });

  const next = [
    ...CONSTELLATION_ANIMALS.map((n) => build(n, "animal", "common")),
    ...CONSTELLATION_OBJECTS.map((n) => build(n, "object", "common")),
    ...CONSTELLATION_MYTHS.map((n) => build(n, "myth", "rare")),
  ];

  saveConstellations(next);
  return next;
}


// ---------- auth helpers ----------
function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

// ✅ این همون auth هست که ارورت بابتش بود
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) return res.status(401).json({ message: "Missing token" });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload; // {sub,email,name,...}
    next();
  } catch (e) {
    return res.status(401).json({ message: "Invalid token" });
  }
}

// ---------- date helpers ----------
function toYMD(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function startOfISOWeek(d) {
  // Monday start
  const date = new Date(d);
  const day = date.getDay(); // 0 Sun .. 6 Sat
  const diff = (day === 0 ? -6 : 1) - day; // move to Monday
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

// ---------- routes ----------
app.get("/health", (req, res) => {
  res.json({ ok: true, port: PORT });
});

// --- auth ---
app.post("/auth/signup", (req, res) => {
  const { name, email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ message: "Password must be at least 6" });
  }

  const users = getUsers();
  const exists = users.find((u) => u.email.toLowerCase() === String(email).toLowerCase());
  if (exists) return res.status(400).json({ message: "Email already exists" });

  const username = ensureUniqueUsername(users, String(email).split("@")[0]);
  const user = {
    id: uid("u_"),
    name: name || "User",
    username,
    email: String(email).toLowerCase(),
    // NOTE: برای پروژه واقعی باید hash بشه (bcrypt). فعلاً ساده نگه داشتیم.
    password: bcrypt.hashSync(String(password), 10),
    avatarDataUrl: "",
    lang: "fa",
    createdAt: new Date().toISOString(),
    constellationsUnlocked: [],
  };

  users.push(user);
  saveUsers(users);

  const accessToken = signToken(user);
  res.json({ accessToken, user: { id: user.id, name: user.name, email: user.email } });
});

app.post("/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  const users = getUsers();
  const user = users.find((u) => u.email.toLowerCase() === String(email).toLowerCase());

  const pass = String(password);
  const matches =
    user &&
    (String(user.password || "").startsWith("$2")
      ? bcrypt.compareSync(pass, user.password)
      : user.password === pass);

  if (!matches) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const accessToken = signToken(user);
  res.json({ accessToken, user: { id: user.id, name: user.name, email: user.email } });
});

app.get("/me", auth, (req, res) => {
  const users = getUsers();
  const user = users.find((u) => u.id === req.user.sub);
  if (!user) return res.status(404).json({ message: "User not found" });
  res.json({
    id: user.id,
    name: user.name,
    username: user.username || toUsername(user.email || user.name),
    joinDate: user.createdAt,
    avatarDataUrl: user.avatarDataUrl || "",
    lang: user.lang || "fa",
    email: user.email,
  });
});

app.patch("/me", auth, (req, res) => {
  const { name, username, avatarDataUrl, lang } = req.body || {};
  const users = getUsers();
  const idx = users.findIndex((u) => u.id === req.user.sub);
  if (idx === -1) return res.status(404).json({ message: "User not found" });

  const user = users[idx];
  if (name !== undefined) user.name = String(name || "User");
  if (username !== undefined) {
    const desired = String(username || "").trim();
    if (!desired) return res.status(400).json({ message: "Username is required" });
    user.username = ensureUniqueUsername(users, desired, user.id);
  }
  if (avatarDataUrl !== undefined) user.avatarDataUrl = String(avatarDataUrl || "");
  if (lang !== undefined) user.lang = String(lang || "fa");

  users[idx] = user;
  saveUsers(users);

  res.json({
    id: user.id,
    name: user.name,
    username: user.username,
    joinDate: user.createdAt,
    avatarDataUrl: user.avatarDataUrl || "",
    lang: user.lang || "fa",
    email: user.email,
  });
});

// --- blocks (Today) ---
app.get("/blocks/today", auth, (req, res) => {
  const blocks = getBlocks();
  const todayYMD = toYMD(new Date());

  const items = blocks
    .filter((b) => b.userId === req.user.sub)
    .filter((b) => (b.ymd || toYMD(new Date(b.createdAt))) === todayYMD)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const totalMinutes = items.reduce((s, x) => s + (Number(x.minutes) || 0), 0);
  res.json({ items, totalMinutes, ymd: todayYMD });
});

app.post("/blocks", auth, (req, res) => {
  const { subject, minutes, type, note } = req.body || {};
  if (!subject || !minutes) {
    return res.status(400).json({ message: "subject and minutes are required" });
  }

  const now = new Date();
  const block = {
    id: uid("b_"),
    userId: req.user.sub,
    subject: String(subject),
    minutes: Number(minutes),
    type: String(type || "focus"),
    note: note ? String(note) : "",
    createdAt: now.toISOString(),
    ymd: toYMD(now),
  };

  const blocks = getBlocks();
  blocks.push(block);
  saveBlocks(blocks);

  res.json({ item: block });
});

app.delete("/blocks/:id", auth, (req, res) => {
  const id = req.params.id;
  const blocks = getBlocks();
  const idx = blocks.findIndex((b) => b.id === id && b.userId === req.user.sub);
  if (idx === -1) return res.status(404).json({ message: "Block not found" });

  blocks.splice(idx, 1);
  saveBlocks(blocks);
  res.json({ ok: true });
});
app.put("/blocks/:id", auth, (req, res) => {
  const id = String(req.params.id);
  const { subject, minutes, type, note } = req.body || {};

  const items = readJson(blocksFile, []);
  const idx = items.findIndex((x) => String(x.id) === id);
  if (idx === -1) return res.status(404).json({ message: "Not found" });

  items[idx] = {
    ...items[idx],
    subject: subject ?? items[idx].subject,
    minutes: Number(minutes ?? items[idx].minutes),
    type: type ?? items[idx].type,
    note: note ?? items[idx].note,
    updatedAt: new Date().toISOString(),
  };

  writeJson(blocksFile, items);
  res.json({ ok: true, item: items[idx] });
});
// همه بلاک‌های کاربر (All-time)
app.get("/blocks/all", auth, (req, res) => {
  const items = readJson(blocksFile, []);
  // اگر چند کاربر داری و تو دیتات userId ذخیره می‌کنی، اینجا باید فیلتر کنی
  res.json({ items });
});

// بلاک‌های همین هفته (Week)
app.get("/blocks/week", auth, (req, res) => {
  const items = readJson(blocksFile, []);
  const now = new Date();

  // شروع هفته (دوشنبه)
  const day = now.getDay(); // 0=Sun
  const diffToMonday = (day === 0 ? -6 : 1) - day;
  const start = new Date(now);
  start.setDate(now.getDate() + diffToMonday);
  start.setHours(0, 0, 0, 0);

  const weekItems = items.filter((b) => {
    const t = new Date(b.createdAt || b.date || b.time || Date.now()).getTime();
    return t >= start.getTime();
  });

  res.json({ items: weekItems });
});


// (اختیاری) ادیت بلاک
app.put("/blocks/:id", auth, (req, res) => {
  const id = req.params.id;
  const blocks = getBlocks();
  const b = blocks.find((x) => x.id === id && x.userId === req.user.sub);
  if (!b) return res.status(404).json({ message: "Block not found" });

  const { subject, minutes, type, note } = req.body || {};
  if (subject !== undefined) b.subject = String(subject);
  if (minutes !== undefined) b.minutes = Number(minutes);
  if (type !== undefined) b.type = String(type);
  if (note !== undefined) b.note = String(note);

  saveBlocks(blocks);
  res.json({ item: b });
});

// --- library: resources ---
app.get("/library/resources", auth, (req, res) => {
  const items = seedResourcesIfEmpty();
  const visible = items.filter((item) => item.userId === null || item.userId === req.user.sub);
  res.json({ items: visible });
});

app.post("/library/resources", auth, (req, res) => {
  const {
    title,
    subject,
    type,
    level,
    tags,
    minutesTotal,
    sessionsCount,
    description,
  } = req.body || {};

  if (!title || !String(title).trim()) {
    return res.status(400).json({ message: "title is required" });
  }

  const next = {
    id: uid("r_"),
    title: String(title).trim(),
    subject: subject ? String(subject).trim() : "",
    type: type ? String(type).trim() : "article",
    level: level ? String(level).trim() : "any",
    tags: Array.isArray(tags)
      ? tags.map((t) => String(t).trim()).filter(Boolean)
      : String(tags || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
    minutesTotal: Number(minutesTotal || 0),
    sessionsCount: Number(sessionsCount || 0),
    description: description ? String(description).trim() : "",
    isSystem: false,
    userId: req.user.sub,
    createdAt: new Date().toISOString(),
    lastStudiedAt: null,
  };

  const items = seedResourcesIfEmpty();
  items.push(next);
  saveResources(items);

  res.json({ item: next });
});

app.patch("/library/resources/:id", auth, (req, res) => {
  const id = String(req.params.id);
  const items = seedResourcesIfEmpty();
  const idx = items.findIndex((x) => x.id === id);
  if (idx === -1) return res.status(404).json({ message: "Resource not found" });

  const item = items[idx];
  if (item.userId !== req.user.sub || item.isSystem) {
    return res.status(403).json({ message: "Not allowed" });
  }

  const {
    title,
    subject,
    type,
    level,
    tags,
    minutesTotal,
    sessionsCount,
    description,
    lastStudiedAt,
  } = req.body || {};

  if (title !== undefined) item.title = String(title || "").trim();
  if (subject !== undefined) item.subject = String(subject || "").trim();
  if (type !== undefined) item.type = String(type || "").trim();
  if (level !== undefined) item.level = String(level || "").trim();
  if (tags !== undefined) {
    item.tags = Array.isArray(tags)
      ? tags.map((t) => String(t).trim()).filter(Boolean)
      : String(tags || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
  }
  if (minutesTotal !== undefined) item.minutesTotal = Number(minutesTotal || 0);
  if (sessionsCount !== undefined) item.sessionsCount = Number(sessionsCount || 0);
  if (description !== undefined) item.description = String(description || "").trim();
  if (lastStudiedAt !== undefined) item.lastStudiedAt = lastStudiedAt || null;

  items[idx] = item;
  saveResources(items);
  res.json({ item });
});

app.delete("/library/resources/:id", auth, (req, res) => {
  const id = String(req.params.id);
  const items = seedResourcesIfEmpty();
  const idx = items.findIndex((x) => x.id === id);
  if (idx === -1) return res.status(404).json({ message: "Resource not found" });

  const item = items[idx];
  if (item.userId !== req.user.sub || item.isSystem) {
    return res.status(403).json({ message: "Not allowed" });
  }

  items.splice(idx, 1);
  saveResources(items);
  res.json({ ok: true });
});

// --- library: constellations ---
app.get("/library/constellations", auth, (req, res) => {
  const items = seedConstellationsIfEmpty();
  const users = getUsers();
  const idx = users.findIndex((u) => u.id === req.user.sub);
  if (idx === -1) return res.status(404).json({ message: "User not found" });

  const user = users[idx];
  const unlocks = ensureUserUnlocks(user);
  const unlockMap = new Map(unlocks.map((u) => [u.id, u.unlockedAt]));

  users[idx] = user;
  saveUsers(users);

  const enriched = items.map((item) => ({
    ...item,
    unlocked: unlockMap.has(item.id),
    unlockedAt: unlockMap.get(item.id) || null,
  }));

  res.json({ items: enriched });
});

app.post("/library/constellations/unlock", auth, (req, res) => {
  const { id, name, category } = req.body || {};
  const items = seedConstellationsIfEmpty();

  let target = null;
  if (id) target = items.find((x) => x.id === id);
  if (!target && name && category) {
    target = items.find((x) => x.name === name && x.category === category);
  }

  if (!target) return res.status(404).json({ message: "Constellation not found" });

  const users = getUsers();
  const idx = users.findIndex((u) => u.id === req.user.sub);
  if (idx === -1) return res.status(404).json({ message: "User not found" });

  const user = users[idx];
  const unlocks = ensureUserUnlocks(user);
  const exists = unlocks.some((u) => u.id === target.id);

  let unlockedAt = null;
  if (!exists) {
    unlockedAt = new Date().toISOString();
    unlocks.push({ id: target.id, unlockedAt });
  } else {
    unlockedAt = unlocks.find((u) => u.id === target.id)?.unlockedAt || null;
  }

  users[idx] = user;
  saveUsers(users);

  res.json({ item: { ...target, unlocked: true, unlockedAt } });
});

// --- weekly stats ---
app.get("/stats/weekly", auth, (req, res) => {
  const blocks = getBlocks().filter((b) => b.userId === req.user.sub);

  const now = new Date();
  const weekStart = startOfISOWeek(now);
  const weekEnd = addDays(weekStart, 7);

  const inWeek = blocks.filter((b) => {
    const t = new Date(b.createdAt).getTime();
    return t >= weekStart.getTime() && t < weekEnd.getTime();
  });

  const blocksThisWeek = inWeek.length;
  const minutesThisWeek = inWeek.reduce((s, x) => s + (Number(x.minutes) || 0), 0);

  // by day (Mon..Sun)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    const ymd = toYMD(d);
    const dayItems = inWeek.filter((x) => (x.ymd || toYMD(new Date(x.createdAt))) === ymd);
    const minutes = dayItems.reduce((s, x) => s + (Number(x.minutes) || 0), 0);
    return { ymd, minutes, blocks: dayItems.length };
  });

  const goals = { blocksGoal: 10, minutesGoal: 300 };
  const blocksPct = Math.min(1, goals.blocksGoal ? blocksThisWeek / goals.blocksGoal : 0);
  const minutesPct = Math.min(1, goals.minutesGoal ? minutesThisWeek / goals.minutesGoal : 0);
  const progressPct = Math.round(((blocksPct + minutesPct) / 2) * 100);

  res.json({
    weekStart: toYMD(weekStart),
    weekEnd: toYMD(addDays(weekStart, 6)),
    blocksThisWeek,
    minutesThisWeek,
    progressPct,
    goals,
    days,
  });
});

app.get("/stats/week", auth, (req, res) => {
  const blocks = getBlocks().filter((b) => b.userId === req.user.sub);

  const now = new Date();
  const weekStart = startOfISOWeek(now);
  const weekEnd = addDays(weekStart, 7);

  const inWeek = blocks.filter((b) => {
    const t = new Date(b.createdAt).getTime();
    return t >= weekStart.getTime() && t < weekEnd.getTime();
  });

  const blocksThisWeek = inWeek.length;
  const minutesThisWeek = inWeek.reduce((s, x) => s + (Number(x.minutes) || 0), 0);

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    const ymd = toYMD(d);
    const dayItems = inWeek.filter((x) => (x.ymd || toYMD(new Date(x.createdAt))) === ymd);
    const minutes = dayItems.reduce((s, x) => s + (Number(x.minutes) || 0), 0);
    return { ymd, minutes, blocks: dayItems.length };
  });

  const noZeroDays = days.filter((d) => d.blocks > 0).length;

  const subjectMap = new Map();
  for (const b of inWeek) {
    const key = String(b.subject || "Unknown").trim() || "Unknown";
    subjectMap.set(key, (subjectMap.get(key) || 0) + (Number(b.minutes) || 0));
  }
  const topSubjects = Array.from(subjectMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([subject, minutes]) => ({ subject, minutes }));

  const goals = { blocksGoal: 10, minutesGoal: 300 };
  const blocksPct = Math.min(1, goals.blocksGoal ? blocksThisWeek / goals.blocksGoal : 0);
  const minutesPct = Math.min(1, goals.minutesGoal ? minutesThisWeek / goals.minutesGoal : 0);
  const progressPct = Math.round(((blocksPct + minutesPct) / 2) * 100);

  res.json({
    weekStart: toYMD(weekStart),
    weekEnd: toYMD(addDays(weekStart, 6)),
    blocksThisWeek,
    minutesThisWeek,
    progressPct,
    goals,
    days,
    noZeroDays,
    topSubjects,
  });
});

app.get("/stats/week/blocks", auth, (req, res) => {
  const blocks = getBlocks().filter((b) => b.userId === req.user.sub);
  const now = new Date();
  const weekStart = startOfISOWeek(now);
  const weekEnd = addDays(weekStart, 7);

  const inWeek = blocks.filter((b) => {
    const t = new Date(b.createdAt).getTime();
    return t >= weekStart.getTime() && t < weekEnd.getTime();
  });

  res.json({ items: inWeek });
});

// ---------- start ----------
app.listen(PORT, () => {
  console.log(`🚀 StarStudy API running on http://localhost:${PORT}`);
});
