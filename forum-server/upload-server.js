const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const jwksClient = require('jwks-rsa');

// Loads a .env file sitting next to this script (gitignored, never
// committed) into process.env, so config like PUBLIC_BASE_URL and any
// directory overrides live in one persistent place instead of being typed
// by hand on the command line every restart — easy to forget, easy to
// fat-finger, and impossible to verify after the fact. Real shell env vars
// still win over anything in .env (checked before assigning, never
// overwritten). No dependency needed for something this small.
function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}
loadDotEnv();
// every data folder in one place (Android shared storage on a phone, <data dir>/storage/* anywhere else): see paths.js
const DIRS = require('./paths').resolveDirs(process.env, __dirname);

// ── Configuration — edit these ──────────────────────────────────
const PORT = process.env.PORT || 8787;

// From your firebaseConfig.projectId (Firebase console → Project settings).
const FIREBASE_PROJECT_ID = 'oepernet-1683535959256';

// Accounts with extra moderation power: can see and delete EVERY user's
// files (not just their own), and moderate the forum. Keep in sync with
// OWNER_EMAILS in shared/account.js and isOwner() in firestore.rules.
const OWNER_EMAILS = (process.env.OWNER_EMAILS || 'sanhackerman@gmail.com,taejiding@gmail.com')
  .split(',').map(s => s.trim()).filter(Boolean);

// Hard upload size cap for files.html's general file storage (both signed-in
// and anonymous) — forum/video/project/message attachments have their own
// caps below. Files up to each group's "permanent" threshold below are kept
// forever; anything larger, up to this hard cap, is accepted but auto-deleted
// after TEMP_FILE_LIFETIME_MS (see cleanupExpiredFiles below) since large
// files eat into the phone's storage fast.
const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1GB

// Signed-in uploads at or under this size are kept forever; anonymous
// uploads use the smaller ANON_PERMANENT_BYTES instead. Either way, files
// above their group's threshold (but under MAX_UPLOAD_BYTES) are temporary.
const SIGNED_IN_PERMANENT_BYTES = 50 * 1024 * 1024; // 50MB
const ANON_PERMANENT_BYTES = 25 * 1024 * 1024; // 25MB
const TEMP_FILE_LIFETIME_MS = 2 * 60 * 60 * 1000; // 2 hours

// Anonymous (not signed in) uploads to files.html AND ai.html's image
// attach (same /upload-file endpoint, same per-IP counter — see
// uploadAnonImage in ai.html) used to be capped at 10 files total per IP,
// ever, tracked forever in anon-uploads.json. That's easy to hit just
// from attaching a handful of images to epic AI over time, permanently
// blocking further anonymous uploads from either feature with no way to
// reset it short of signing in — explicitly removed at the user's
// request ("set them to unlimited"). Infinity keeps the counter/tracking
// machinery below intact (anon-uploads.json still records who's
// uploaded what, useful for diagnostics) without ever actually blocking
// anyone. Reintroduce a real number here if anonymous upload abuse
// becomes an actual problem.
const ANON_UPLOAD_LIMIT = Infinity;

// Origins allowed to call this server. Add more if you test from elsewhere.
const ALLOWED_ORIGINS = ['https://oeper.dev', 'http://localhost:8765'];

// The public URL this server is reachable at (your Cloudflare Tunnel address).
// Quick tunnels print a fresh https://xxxx.trycloudflare.com URL every time
// you start cloudflared — update this line (and forum.html's SERVER_ENDPOINT)
// whenever that changes. A named tunnel with a fixed hostname avoids that.
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'http://localhost:8787';

// Discord webhook for the forum's Report button. Kept server-side on purpose —
// this URL grants posting rights to your Discord channel to anyone who has
// it, so it must never be embedded in any page's public source. Env-var
// only, no hardcoded fallback — a literal webhook URL used to sit right
// here as a fallback default, which meant it was sitting in this
// repo's public git history the whole time. If you're reading this after
// that fallback existed: that webhook is burned — delete it in Discord's
// channel integration settings and create a fresh one, then set its URL
// via DISCORD_REPORT_WEBHOOK below (or in your .env). /report degrades to
// a clear "not configured" error instead of a crash if this is unset.
const DISCORD_REPORT_WEBHOOK = process.env.DISCORD_REPORT_WEBHOOK || null;

// Minimum seconds between reports from the same signed-in user, to keep one
// person from flooding your Discord channel.
const REPORT_COOLDOWN_SECONDS = 10;

// Where forum post/comment attachments get saved (any signed-in user, via
// /upload). These are never publicly listed as a directory — only reachable
// via the specific URL a post/comment embeds. Needs termux-setup-storage
// (see forum-server/README.md) so Termux can write to shared storage.
const UPLOAD_DIR = DIRS.forum;

// Where files.html's personal file storage saves uploads — any signed-in
// user, not just owners, plus the occasional anonymous upload. /my-files
// only ever returns entries recorded in file-owners.json below (never a
// raw directory listing), so pointing this at your actual Documents folder
// doesn't expose anything that wasn't deliberately uploaded through the
// tool — except that any file already sitting in this folder becomes
// fetchable at /docs/<its exact filename> if someone knows or guesses it,
// since static serving covers the whole folder. Uploaded files get random
// generated names, so this mainly matters for pre-existing files with
// predictable names.
const USER_FILES_DIR = DIRS.files;

// Tiny JSON-file "database" recording who uploaded each file.html file, so
// /my-files can filter to just the requesting account's own uploads.
const META_FILE = process.env.META_FILE || path.join(__dirname, 'file-owners.json');

// Per-user folder trees for files.html — { [email]: ["Docs", "Docs/2024", ...] }.
// Folders are a pure metadata concept (no matching directory on disk — every
// uploaded file still lands flat in USER_FILES_DIR under a random generated
// name; "folder" is just a label on that file's entry in file-owners.json).
// This list is what lets an *empty* folder exist and show up in navigation.
const FOLDERS_FILE = process.env.FOLDERS_FILE || path.join(__dirname, 'user-folders.json');

// Tracks anonymous uploads per IP address (their one free upload).
const ANON_FILE = process.env.ANON_FILE || path.join(__dirname, 'anon-uploads.json');

// Long-form video uploads (videos.html) — its own much higher size cap,
// since actual video files blow past MAX_ATTACHMENT_BYTES fast. Shares a
// folder with forum attachments by default. Metadata (title/description/
// votes) lives in Firestore; this only stores the raw file and hands back a URL.
const VIDEO_DIR = DIRS.videos;
const MAX_VIDEO_BYTES = Number(process.env.MAX_VIDEO_BYTES) || 300 * 1024 * 1024; // 300MB

// User-uploaded projects (projects.html) — any signed-in user.
const PROJECT_DIR = DIRS.projects;
const MAX_PROJECT_BYTES = Number(process.env.MAX_PROJECT_BYTES) || 100 * 1024 * 1024; // 100MB

// Chat attachments (messages.html) — currently just voice messages, any
// signed-in user, kept small since these are short recordings not files.
const MESSAGE_DIR = DIRS.messages;
const MAX_MESSAGE_BYTES = Number(process.env.MAX_MESSAGE_BYTES) || 20 * 1024 * 1024; // 20MB
// ──────────────────────────────────────────────────────────────

[UPLOAD_DIR, USER_FILES_DIR, VIDEO_DIR, PROJECT_DIR, MESSAGE_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

function loadJson(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return {}; }
  try { return JSON.parse(raw); } catch {
    // The file exists but isn't valid JSON — likely a torn write from a
    // crash mid-save (shouldn't happen now that saveJson writes atomically,
    // but better safe). Move it aside instead of silently treating it as
    // empty, so the next save can't clobber data that might be recoverable.
    const backupPath = `${file}.corrupted-${Date.now()}`;
    try { fs.renameSync(file, backupPath); console.error(`${file} was corrupted — moved to ${backupPath}`); } catch {}
    return {};
  }
}
function saveJson(file, data) {
  // Atomic write: write to a temp file, then rename over the target. A
  // crash or an overlapping write mid-save can then never leave a
  // truncated/corrupt JSON file behind — the rename is atomic at the
  // filesystem level, so readers always see either the old or new content,
  // never a half-written mix of both.
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}
const loadMeta = () => loadJson(META_FILE);
const saveMeta = meta => saveJson(META_FILE, meta);
const loadAnon = () => loadJson(ANON_FILE);
const saveAnon = data => saveJson(ANON_FILE, data);
function isOwner(email) { return OWNER_EMAILS.includes(email); }

// Deletes files.html uploads past their expiresAt (files over their group's
// "permanent" size threshold — see SIGNED_IN_PERMANENT_BYTES/ANON_PERMANENT_BYTES
// above). Runs on a timer and once at startup, since the server may have been
// off past some files' expiry.
function cleanupExpiredFiles() {
  const meta = loadMeta();
  const now = Date.now();
  const resolvedDir = path.resolve(USER_FILES_DIR);
  let changed = false;
  for (const [filename, m] of Object.entries(meta)) {
    if (!m.expiresAt || m.expiresAt > now) continue;
    try { fs.unlinkSync(path.join(resolvedDir, filename)); } catch {}
    delete meta[filename];
    changed = true;
  }
  if (changed) saveMeta(meta);
}
setInterval(cleanupExpiredFiles, 5 * 60 * 1000); // every 5 minutes

// { [email]: [path, ...] } — loadJson/saveJson default to {} objects, which
// is also the right empty-state shape here (no keys = no one has folders yet).
const loadFolders = () => loadJson(FOLDERS_FILE);
const saveFolders = data => saveJson(FOLDERS_FILE, data);

// Folder paths are "/"-joined segments (e.g. "Docs/2024"). Each segment:
// letters/numbers/spaces/-_() only, 1-40 chars; max 5 levels deep. Returns
// null for anything invalid rather than trying to guess a "fixed" version.
function sanitizeFolderPath(raw) {
  if (typeof raw !== 'string') return null;
  const segments = raw.split('/').map(s => s.trim()).filter(Boolean);
  if (segments.length === 0 || segments.length > 5) return null;
  for (const seg of segments) {
    if (seg.length > 40 || !/^[A-Za-z0-9 _\-()]+$/.test(seg)) return null;
  }
  return segments.join('/');
}
// Every ancestor of a path, root-to-leaf: "Docs/2024/Q1" -> ["Docs", "Docs/2024", "Docs/2024/Q1"].
function folderAncestors(p) {
  const segments = p.split('/');
  return segments.map((_, i) => segments.slice(0, i + 1).join('/'));
}

const app = express();
// req.ip = the real visitor: the tunnel (cloudflared, on this same machine) passes it in X-Forwarded-For. Only a loopback peer is trusted
// to say so, so nobody on the network can fake an address (the server also only listens on loopback unless LISTEN_HOST says otherwise).
app.set('trust proxy', 'loopback');
app.use(require('./rate-limit')());
// Moving to another computer: maintenance mode + the key-protected /migrate/* door (off unless MIGRATE_KEY and MIGRATE_UNTIL are in .env): see migrate.js.
require('./migrate').mount(app, { dirs: DIRS, base: __dirname });
// Searver app remote control (before the body parsers) — see remote-proxy.js.
require('./remote-proxy')(app);
app.use(cors({ origin: ALLOWED_ORIGINS }));
// small JSON bodies everywhere except the routes that bring their own (bigger) parser
const jsonSmall = express.json({ limit: '10kb' });
app.use((req, res, next) => /^\/(file-access|translate)(\/|$)/.test(req.path) ? next() : jsonSmall(req, res, next));

// Verifies Firebase Auth ID tokens without needing the Admin SDK or any
// service-account secret on the device — just checks the signature against
// Google's public keys for Firebase's token-signing service.
const jwks = jwksClient({
  jwksUri: 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
});
function getKey(header, callback) {
  jwks.getSigningKey(header.kid, (err, key) => {
    if (err) return callback(err);
    callback(null, key.getPublicKey());
  });
}

function verifyFirebaseToken(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing sign-in token' });
  jwt.verify(token, getKey, {
    algorithms: ['RS256'],
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    audience: FIREBASE_PROJECT_ID,
  }, (err, decoded) => {
    if (err) return res.status(401).json({ error: 'Invalid or expired sign-in token' });
    req.user = decoded;
    next();
  });
}

// Like verifyFirebaseToken, but a missing/invalid token just means
// req.user stays null instead of rejecting the request — used where
// anonymous access is allowed but signed-in gets different treatment.
function optionalAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) { req.user = null; return next(); }
  jwt.verify(token, getKey, {
    algorithms: ['RS256'],
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    audience: FIREBASE_PROJECT_ID,
  }, (err, decoded) => {
    req.user = err ? null : decoded;
    next();
  });
}

// The unique prefix (base36 timestamp + a few random chars) is still what
// actually guarantees no collisions and keeps a file unguessable when it's
// not otherwise indexed anywhere (see the /upload comment below) — that
// property matters and isn't going away. What used to happen on top of it
// was throwing the original filename away entirely, so "vacation-photo.jpg"
// became indistinguishable noise like "1786889001234-x7f2a9.jpg" in every
// URL, download, and file listing. Now the slugified original name rides
// along after the unique prefix instead, so the same upload becomes
// something like "m5k2p1x9-vacation-photo.jpg" — still can't collide or be
// guessed, but at least reads as what it is.
function makeFilename(originalname) {
  const ext = path.extname(originalname).slice(0, 10).replace(/[^a-zA-Z0-9.]/g, '');
  const base = path.basename(originalname, path.extname(originalname))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const unique = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return (base ? `${unique}-${base}` : unique) + ext;
}

// Quotas, suspensions, trash, audit log, AI moderation + the owner-only
// /admin/* API behind storage.html — see storage-admin.js. Must be set up
// before the /docs static route at the bottom of this file, since it
// registers the middleware that hides quarantined files from it.
// Private / public files and the signed links that open private ones — see file-access.js.
const fileAccess = require('./file-access')({
  dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname, loadMeta, publicBaseUrl: PUBLIC_BASE_URL,
});
const storage = require('./storage-admin')(app, {
  verifyFirebaseToken, isOwner, USER_FILES_DIR, loadMeta, saveMeta, loadFolders, loadJson, saveJson,
  publicBaseUrl: PUBLIC_BASE_URL, dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname,
  fileAccess,
});

// Cloud saves for the one office suite (oeper.dev/one) — see one-sync.js.
const oneSync = require('./one-sync')(app, {
  verifyFirebaseToken, isOwner, USER_FILES_DIR, loadMeta, saveMeta, loadFolders, saveFolders, storage, makeFilename,
  publicBaseUrl: PUBLIC_BASE_URL,
});

// Discord bot hosting for oeper.dev/dbhosting — see dbhosting.js.
const dbhosting = require('./dbhosting')(app, {
  verifyFirebaseToken, isOwner, loadJson, saveJson,
  dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname,
});

// oneLang's own translator (NLLB on this machine, see translator/) — see translate-proxy.js.
require('./translate-proxy')(app, { verifyFirebaseToken, isOwner, dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname });

// Epicenter's app files (oeper.dev/epicenter): uploads by signed-in users or publish keys, public downloads — see epicenter-files.js.
require('./epicenter-files')(app, { dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname, publicBaseUrl: PUBLIC_BASE_URL });

// New Searver Android builds pushed from the developer's PC (needs RELEASE_KEY in .env) — see app-release.js.
require('./app-release')(app, { dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname });

// The exact same bytes uploaded twice (a feed image also sent as a chat
// attachment, the same voice note in two conversations, ...) only takes up
// disk space once, where the filesystem allows it — see dedupe.js.
const dedupe = require('./dedupe')(process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname);

// ── Forum post/comment attachments — any signed-in user, any file type. ──
// Not part of the file-owners.json metadata system and never listed
// publicly — only reachable via the specific URL a post/comment embeds.
const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024; // 50MB
const uploadAttachment = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, makeFilename(file.originalname)),
  }),
  limits: { fileSize: MAX_ATTACHMENT_BYTES },
});

app.post('/upload', verifyFirebaseToken, storage.suspendGuard, (req, res) => {
  uploadAttachment.single('file')(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file received' });
    await dedupe.dedupeUpload(req.file.path, req.file.size);
    const url = `${PUBLIC_BASE_URL}/files/${req.file.filename}`;
    storage.audit(req.user.email, 'upload', req.file.filename, { dest: 'forum', name: req.file.originalname, size: req.file.size, url });
    res.json({ url });
  });
});

// ── Long-form video uploads (videos.html) — any signed-in user. ──────────
const uploadVideo = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, VIDEO_DIR),
    filename: (req, file, cb) => cb(null, makeFilename(file.originalname)),
  }),
  limits: { fileSize: MAX_VIDEO_BYTES },
});

app.post('/upload-video', verifyFirebaseToken, storage.suspendGuard, (req, res) => {
  uploadVideo.single('file')(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file received' });
    await dedupe.dedupeUpload(req.file.path, req.file.size);
    const url = `${PUBLIC_BASE_URL}/videos/${req.file.filename}`;
    storage.audit(req.user.email, 'upload', req.file.filename, { dest: 'video', name: req.file.originalname, size: req.file.size, url });
    res.json({ url });
  });
});

// ── Project uploads (projects.html) — any signed-in user. ────────────────
const uploadProject = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, PROJECT_DIR),
    filename: (req, file, cb) => cb(null, makeFilename(file.originalname)),
  }),
  limits: { fileSize: MAX_PROJECT_BYTES },
});

app.post('/upload-project', verifyFirebaseToken, storage.suspendGuard, (req, res) => {
  uploadProject.single('file')(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file received' });
    await dedupe.dedupeUpload(req.file.path, req.file.size);
    const url = `${PUBLIC_BASE_URL}/projects/${req.file.filename}`;
    storage.audit(req.user.email, 'upload', req.file.filename, { dest: 'project', name: req.file.originalname, size: req.file.size, url });
    res.json({ url });
  });
});

// ── Chat attachments (messages.html), e.g. voice messages — any signed-in
// user. ───────────────────────────────────────────────────────────────
const uploadMessageFile = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, MESSAGE_DIR),
    filename: (req, file, cb) => cb(null, makeFilename(file.originalname)),
  }),
  limits: { fileSize: MAX_MESSAGE_BYTES },
});

app.post('/upload-message', verifyFirebaseToken, storage.suspendGuard, (req, res) => {
  uploadMessageFile.single('file')(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file received' });
    await dedupe.dedupeUpload(req.file.path, req.file.size);
    const url = `${PUBLIC_BASE_URL}/messages-media/${req.file.filename}`;
    storage.audit(req.user.email, 'upload', req.file.filename, { dest: 'message', name: req.file.originalname, size: req.file.size, url });
    res.json({ url });
  });
});

// ── Personal file storage (files.html) — both signed-in and anonymous
// uploads accept files up to MAX_UPLOAD_BYTES (1GB); anything over each
// group's "permanent" threshold gets an expiresAt and is purged by
// cleanupExpiredFiles below. Anonymous visitors are additionally capped
// at ANON_UPLOAD_LIMIT uploads total (per IP, tracked forever in
// anon-uploads.json). ─────────────────────────────────────────────────
const userFileStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, USER_FILES_DIR),
  filename: (req, file, cb) => cb(null, makeFilename(file.originalname)),
});
const uploadUserFile = multer({ storage: userFileStorage, limits: { fileSize: MAX_UPLOAD_BYTES }, fileFilter: storage.fileFilter });
const uploadAnonFile = multer({ storage: userFileStorage, limits: { fileSize: MAX_UPLOAD_BYTES }, fileFilter: storage.fileFilter });
// No fileSize limit at all — owners (OWNER_EMAILS) get truly unlimited
// upload size on files.html, not just the 1GB cap everyone else gets.
const uploadOwnerFile = multer({ storage: userFileStorage });

function expiryFor(size, permanentBytes) {
  return size > permanentBytes ? Date.now() + TEMP_FILE_LIFETIME_MS : null;
}

app.post('/upload-file', optionalAuth, storage.uploadGate, (req, res) => {
  if (req.user) {
    const owner = isOwner(req.user.email);
    const uploader = owner ? uploadOwnerFile : uploadUserFile;
    uploader.single('file')(req, res, async err => {
      if (err) return res.status(400).json({ error: err.message });
      if (!req.file) return res.status(400).json({ error: 'No file received' });
      // Authoritative quota check now that the real size is known (the
      // up-front one in uploadGate only sees the declared Content-Length).
      if (storage.overQuota(req.user.email, req.file.size)) {
        try { fs.unlinkSync(req.file.path); } catch {}
        return res.status(413).json({ error: 'Not enough storage for this file.' });
      }
      await dedupe.dedupeUpload(req.file.path, req.file.size);
      // Folder is optional (root upload if omitted) and only meaningful for
      // signed-in uploads — validated the same way /folders validates a new
      // folder, but an upload into a not-yet-created folder implicitly
      // creates it (and its ancestors), same as most file managers do.
      let folder = '';
      if (req.body.folder) {
        const clean = sanitizeFolderPath(req.body.folder);
        if (clean === null) return res.status(400).json({ error: 'Invalid folder' });
        folder = clean;
        const folders = loadFolders();
        const mine = folders[req.user.email] || [];
        const toAdd = folderAncestors(folder).filter(p => !mine.includes(p));
        if (toAdd.length) { folders[req.user.email] = [...mine, ...toAdd]; saveFolders(folders); }
      }
      // Owners' own uploads are also exempt from the temporary-file expiry —
      // "unlimited" means unlimited, not "unlimited but still gets deleted".
      const expiresAt = owner ? null : expiryFor(req.file.size, SIGNED_IN_PERMANENT_BYTES);
      // private unless the page asked for public (its "new uploads are…" setting, or sharing a One document on purpose)
      const access = req.body && req.body.access === 'public' ? 'public' : 'private';
      const meta = loadMeta();
      meta[req.file.filename] = {
        email: req.user.email,
        name: req.file.originalname,
        size: req.file.size,
        mtime: Date.now(),
        folder,
        expiresAt,
        access,
      };
      saveMeta(meta);
      fileAccess.invalidate();
      storage.afterUpload(req.file.filename);
      res.json({ url: fileAccess.urlFor(req.file.filename, meta[req.file.filename]), expiresAt, access });
    });
    return;
  }

  // Anonymous: up to ANON_UPLOAD_LIMIT uploads per IP, ever.
  const ip = req.ip;
  const anon = loadAnon();
  if ((anon[ip] || 0) >= ANON_UPLOAD_LIMIT) {
    return res.status(403).json({ error: `Sign in to upload more — anonymous uploads are limited to ${ANON_UPLOAD_LIMIT} files per person.` });
  }
  uploadAnonFile.single('file')(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file received' });
    await dedupe.dedupeUpload(req.file.path, req.file.size);
    anon[ip] = (anon[ip] || 0) + 1;
    saveAnon(anon);
    const expiresAt = expiryFor(req.file.size, ANON_PERMANENT_BYTES);
    const meta = loadMeta();
    meta[req.file.filename] = {
      email: null,
      name: req.file.originalname,
      size: req.file.size,
      mtime: Date.now(),
      expiresAt,
    };
    saveMeta(meta);
    storage.afterUpload(req.file.filename);
    res.json({ url: `${PUBLIC_BASE_URL}/docs/${req.file.filename}`, expiresAt });
  });
});

// Lists the requesting account's own uploads. Owners see everyone's, since
// they're responsible for managing the phone's storage.
app.get('/my-files', verifyFirebaseToken, (req, res) => {
  const meta = loadMeta();
  const mine = isOwner(req.user.email);
  const seen = new Set();
  const entries = Object.entries(meta)
    .filter(([, m]) => mine || m.email === req.user.email)
    .map(([filename, m]) => {
      seen.add(filename);
      return {
        filename,
        name: m.name || filename,
        size: m.size || 0,
        mtime: m.mtime || 0,
        email: m.email,
        folder: m.folder || '',
        expiresAt: m.expiresAt || null,
        quarantined: !!m.quarantined,
        modStatus: m.mod ? m.mod.status : null,
        access: fileAccess.accessOf(m),
        url: fileAccess.urlFor(filename, m),
        openUrl: m.email === req.user.email ? oneSync.openUrlFor(m, filename) : null,
      };
    });

  // Owners also get files that physically exist in USER_FILES_DIR but were
  // never recorded in file-owners.json — e.g. uploaded before tracking
  // existed, dropped in manually, or a write that landed on disk but whose
  // metadata save failed. Without this, those files are invisible forever
  // since /my-files otherwise only ever reads from the JSON.
  if (mine) {
    try {
      const resolvedDir = path.resolve(USER_FILES_DIR);
      for (const filename of fs.readdirSync(resolvedDir)) {
        if (seen.has(filename)) continue;
        let stat;
        try { stat = fs.statSync(path.join(resolvedDir, filename)); } catch { continue; }
        if (!stat.isFile()) continue;
        entries.push({
          filename,
          name: filename,
          size: stat.size,
          mtime: stat.mtimeMs,
          email: null,
          folder: '',
          access: 'private',
          url: fileAccess.signedUrl(filename),
          untracked: true,
        });
      }
    } catch {}
  }

  entries.sort((a, b) => b.mtime - a.mtime);

  // Folders: { email, path } pairs — just your own unless you're an owner
  // looking at everyone's, in which case every user's folder tree comes
  // back tagged with whose it is, so the client can group per-user.
  const allFolders = loadFolders();
  const folders = mine
    ? Object.entries(allFolders).flatMap(([email, paths]) => paths.map(path => ({ email, path })))
    : (allFolders[req.user.email] || []).map(path => ({ email: req.user.email, path }));

  // Usage is always the requester's OWN total, even for owners looking at
  // everyone's files — it's what the quota bar in files.html shows.
  const usage = { used: storage.usageFor(req.user.email, meta), limit: mine ? null : storage.quotaFor(req.user.email) };
  res.json({ files: entries, folders, usage });
});

// Switch files between private and public. Body: { filenames: [...] | all: true, access: 'private' | 'public' }.
// Only the person's own files (an owner account can't flip other people's here either), and never One suite documents
// or anonymous uploads, whose access is fixed. `all` is how someone makes everything uploaded before access existed private.
app.post('/file-access', verifyFirebaseToken, express.json({ limit: '200kb' }), (req, res) => {
  const access = req.body && req.body.access;
  if (access !== 'private' && access !== 'public') return res.status(400).json({ error: 'access must be private or public' });
  const meta = loadMeta();
  const names = req.body.all === true
    ? Object.keys(meta).filter(f => meta[f].email === req.user.email)
    : (Array.isArray(req.body.filenames) ? req.body.filenames.slice(0, 2000).map(String) : []);
  let changed = 0, skipped = 0;
  for (const f of names) {
    const m = meta[f];
    if (!m || m.email !== req.user.email || m.oneApp) { skipped++; continue; }
    if (fileAccess.accessOf(m) !== access || m.access !== access) { m.access = access; changed++; }
  }
  if (changed) saveMeta(meta);
  fileAccess.invalidate();
  res.json({ ok: true, changed, skipped });
});

// A link to one of the person's files that others can open: a private file gets a signed link that stops working after
// `hours` (default 7 days, at most 30); a public file just gets its normal link.
app.post('/file-link', verifyFirebaseToken, express.json({ limit: '10kb' }), (req, res) => {
  const filename = String((req.body && req.body.filename) || '');
  const m = loadMeta()[filename];
  if (!m || (m.email !== req.user.email && !isOwner(req.user.email))) return res.status(404).json({ error: 'File not found' });
  if (m.quarantined) return res.status(451).json({ error: 'This file is under review.' });
  const hours = Math.min(Math.max(Number(req.body.hours) || 168, 1), 720);
  const access = fileAccess.accessOf(m);
  res.json({ url: access === 'public' ? fileAccess.plainUrl(filename) : fileAccess.signedUrl(filename, hours * 3600 * 1000), access, expiresAt: access === 'public' ? null : Date.now() + hours * 3600 * 1000 });
});

// Create a folder (and any missing ancestors) for the requesting account.
app.post('/folders', verifyFirebaseToken, (req, res) => {
  const clean = sanitizeFolderPath(req.body && req.body.path);
  if (clean === null) return res.status(400).json({ error: 'Invalid folder name — letters, numbers, spaces, -_() only, up to 5 levels deep.' });
  const folders = loadFolders();
  const mine = folders[req.user.email] || [];
  const toAdd = folderAncestors(clean).filter(p => !mine.includes(p));
  if (toAdd.length) { folders[req.user.email] = [...mine, ...toAdd]; saveFolders(folders); }
  res.json({ ok: true, path: clean });
});

// Delete a folder — requester's own, or an owner's on anyone's behalf.
// Only succeeds if empty: no files filed under it and no subfolders. This
// matches ordinary file-manager behavior (empty the folder first) instead
// of silently cascading a delete or orphaning files into root.
app.delete('/folders', verifyFirebaseToken, (req, res) => {
  const clean = sanitizeFolderPath(req.body && req.body.path);
  if (clean === null) return res.status(400).json({ error: 'Invalid folder' });
  const targetEmail = (isOwner(req.user.email) && req.body.email) ? req.body.email : req.user.email;
  const folders = loadFolders();
  const mine = folders[targetEmail] || [];
  if (!mine.includes(clean)) return res.status(404).json({ error: 'Folder not found' });

  const hasSubfolder = mine.some(p => p !== clean && p.startsWith(clean + '/'));
  const meta = loadMeta();
  const hasFiles = Object.values(meta).some(m => m.email === targetEmail && m.folder === clean);
  if (hasSubfolder || hasFiles) return res.status(409).json({ error: 'Folder is not empty — move or delete its contents first.' });

  folders[targetEmail] = mine.filter(p => p !== clean);
  saveFolders(folders);
  res.json({ ok: true });
});

// Move a file into a different folder (or back to root with folder: "").
// Own file, or an owner's on anyone's behalf.
app.post('/move-file', verifyFirebaseToken, (req, res) => {
  const filename = path.basename(String(req.body && req.body.filename || ''));
  const meta = loadMeta();
  const entry = meta[filename];
  if (!entry) return res.status(404).json({ error: 'File not found' });
  if (entry.email !== req.user.email && !isOwner(req.user.email)) {
    return res.status(403).json({ error: 'You can only move your own files' });
  }
  const rawTarget = req.body && req.body.folder;
  let target = '';
  if (rawTarget) {
    target = sanitizeFolderPath(rawTarget);
    if (target === null) return res.status(400).json({ error: 'Invalid folder' });
    const folders = loadFolders();
    const owned = folders[entry.email] || [];
    if (!owned.includes(target)) return res.status(404).json({ error: 'Target folder does not exist' });
  }
  entry.folder = target;
  saveMeta(meta);
  res.json({ ok: true });
});

// Rename a file's display name (the random generated filename on disk, and
// its URL, never change — only the human-readable name shown in the UI).
app.post('/rename-file', verifyFirebaseToken, (req, res) => {
  const filename = path.basename(String(req.body && req.body.filename || ''));
  const name = String(req.body && req.body.name || '').trim();
  if (!name || name.length > 200) return res.status(400).json({ error: 'Invalid name' });
  const meta = loadMeta();
  const entry = meta[filename];
  if (!entry) return res.status(404).json({ error: 'File not found' });
  if (entry.email !== req.user.email && !isOwner(req.user.email)) {
    return res.status(403).json({ error: 'You can only rename your own files' });
  }
  entry.name = name;
  saveMeta(meta);
  res.json({ ok: true });
});

// Delete: the file's own uploader, or an owner.
app.delete('/docs/:filename', verifyFirebaseToken, (req, res) => {
  const base = path.basename(req.params.filename);
  if (!base || base !== req.params.filename) return res.status(400).json({ error: 'Invalid filename' });

  const meta = loadMeta();
  const entry = meta[base];
  const owner = isOwner(req.user.email);
  if (entry) {
    if (entry.email !== req.user.email && !owner) {
      return res.status(403).json({ error: 'You can only delete your own files' });
    }
  } else if (!owner) {
    // No metadata for this file and the requester isn't an owner — there's
    // no way to prove they uploaded it, so refuse rather than guess.
    return res.status(404).json({ error: 'File not found' });
  }

  const resolvedDir = path.resolve(USER_FILES_DIR);
  const target = path.join(resolvedDir, base);
  if (!target.startsWith(resolvedDir + path.sep)) return res.status(400).json({ error: 'Invalid filename' });
  // Goes to the trash (retention is an owner setting; 0 days = permanent),
  // so an accidental delete or a mistaken moderation call is recoverable.
  storage.moveToTrash(base, req.user.email);
  res.json({ ok: true });
});

const lastReportAt = new Map(); // email -> timestamp, simple per-user cooldown

// Every reportable content type on the site: forum posts/comments, long-form
// videos, Stories, Notes, chat messages/conversations, and profiles.
const REPORT_TYPE_META = {
  post: { emoji: '📝', label: 'Post' },
  comment: { emoji: '💬', label: 'Comment' },
  video: { emoji: '🎥', label: 'Video' },
  story: { emoji: '📔', label: 'Story' },
  note: { emoji: '🗒️', label: 'Note' },
  message: { emoji: '✉️', label: 'Message' },
  conversation: { emoji: '👥', label: 'Conversation' },
  profile: { emoji: '👤', label: 'Profile' },
};
// Color-coded by severity rather than content type, since that's what
// actually matters for triage — a harassment report on a comment is more
// urgent than a spam report on a video. Kept in sync with
// shared/dialog.js's REPORT_CATEGORIES (same list, same order); validated
// independently here rather than trusting whatever category string the
// client happens to send, same as REPORT_TYPE_META above.
const REPORT_CATEGORY_COLORS = {
  'spam': 0xf5a623,
  'harassment or bullying': 0xe74c3c,
  'hate speech': 0xc0392b,
  'nudity or sexual content': 0x9b59b6,
  'violence or illegal content': 0x8b0000,
  'something else': 0x7f8c8d,
};

app.post('/report', verifyFirebaseToken, async (req, res) => {
  if (!DISCORD_REPORT_WEBHOOK) return res.status(503).json({ error: 'Reporting is not configured on this server yet.' });
  const email = req.user.email || req.user.user_id || req.user.sub;
  const now = Date.now();
  const last = lastReportAt.get(email) || 0;
  if (now - last < REPORT_COOLDOWN_SECONDS * 1000) {
    return res.status(429).json({ error: `Please wait a few seconds before reporting again` });
  }

  const {
    type, category, reason, postId, commentId, itemId, url,
    contentPreview, contentAuthorEmail, reporterName,
  } = req.body || {};
  const typeMeta = REPORT_TYPE_META[type];
  if (!typeMeta) return res.status(400).json({ error: 'Invalid report type' });
  const categoryColor = REPORT_CATEGORY_COLORS[category];
  if (categoryColor === undefined) return res.status(400).json({ error: 'Invalid report category' });

  // reason is optional now that category carries the primary signal (a
  // report of "harassment or bullying" is already actionable on its own —
  // requiring verbose text on top of that just added friction for no real
  // gain). Everything free-text is still length-capped before it ever
  // reaches Discord's own field-length limits.
  const fields = [
    { name: 'Reported by', value: String(email).slice(0, 200), inline: true },
    { name: 'Category', value: String(category), inline: true },
  ];
  if (contentAuthorEmail && typeof contentAuthorEmail === 'string') {
    fields.push({ name: 'Content author', value: contentAuthorEmail.slice(0, 200), inline: true });
  }
  if (contentPreview && typeof contentPreview === 'string' && contentPreview.trim()) {
    fields.push({ name: 'Content preview', value: contentPreview.trim().slice(0, 400), inline: false });
  }
  if (reason && typeof reason === 'string' && reason.trim()) {
    fields.push({ name: 'Additional details', value: reason.trim().slice(0, 800), inline: false });
  }
  if (url && typeof url === 'string') fields.push({ name: 'Link', value: url.slice(0, 300), inline: false });
  const ids = [
    postId ? `post: ${postId}` : null,
    commentId ? `comment: ${commentId}` : null,
    itemId ? `item: ${itemId}` : null,
  ].filter(Boolean).join(' · ');
  if (ids) fields.push({ name: 'IDs', value: ids.slice(0, 300), inline: false });

  const embed = {
    title: `${typeMeta.emoji} ${typeMeta.label} reported`,
    color: categoryColor,
    author: reporterName && typeof reporterName === 'string' ? { name: reporterName.slice(0, 200) } : undefined,
    fields,
    timestamp: new Date().toISOString(),
  };

  try {
    const discordRes = await fetch(DISCORD_REPORT_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed] }),
    });
    if (!discordRes.ok) throw new Error(`Discord webhook responded ${discordRes.status}`);
    lastReportAt.set(email, now);
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({ error: 'Could not deliver report: ' + err.message });
  }
});

// The site's own origin (oeper.dev) is always cross-origin from this
// server's (fs.oeper.dev), and browsers ignore an <a download> link's
// request to save-as rather than navigate for a cross-origin URL unless the
// response itself says so — so without this, every "download" button on the
// site just opens the file in-browser like any other link. A `?dl=1` query
// param (added by the client only on an actual download action, never on an
// inline preview/thumbnail/player URL, which must keep rendering normally)
// opts a request into a real attachment response.
function asDownload(req, res, next) {
  if (req.query.dl == null) return next();
  let name;
  try { name = decodeURIComponent(path.basename(req.path)).replace(/[\r\n"]/g, ''); } catch { return next(); }
  const asciiName = name.replace(/[^\x20-\x7E]/g, '_');
  res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  next();
}
app.use('/files', asDownload, express.static(UPLOAD_DIR, { maxAge: '30d' }));
app.use('/docs', fileAccess.gate, asDownload, express.static(USER_FILES_DIR, { maxAge: '30d', setHeaders: fileAccess.setHeaders }));
app.use('/videos', asDownload, express.static(VIDEO_DIR, { maxAge: '30d' }));
app.use('/projects', asDownload, express.static(PROJECT_DIR, { maxAge: '30d' }));
app.use('/messages-media', asDownload, express.static(MESSAGE_DIR, { maxAge: '30d' }));

app.get('/', (req, res) => res.send('oeperweb forum upload server is running.'));

cleanupExpiredFiles(); // catch up on anything that expired while the server was off

// Resolved (absolute) paths and current record counts, printed on every
// boot — a wrong USER_FILES_DIR or a metadata file that's pointing at the
// wrong directory (e.g. because the server was started from a different
// checkout of this repo) shows up immediately here instead of silently
// causing files to go "missing" from the site.
// Only this machine can reach the server: cloudflared runs here and forwards the public traffic. LISTEN_HOST=0.0.0.0 in .env
// opens it to the local network again (only needed if the tunnel runs on another computer).
const LISTEN_HOST = process.env.LISTEN_HOST || '127.0.0.1';
if (LISTEN_HOST === '127.0.0.1') {
  // "localhost" may resolve to ::1 for the tunnel; answer there too when this machine has IPv6 (best effort)
  const v6 = require('http').createServer(app);
  v6.on('error', () => {});
  v6.listen(PORT, '::1');
}
app.listen(PORT, LISTEN_HOST, () => console.log(
  `Upload server listening on port ${PORT} (public base: ${PUBLIC_BASE_URL})\n` +
  `  forum attachments -> ${path.resolve(UPLOAD_DIR)}\n` +
  `  personal files     -> ${path.resolve(USER_FILES_DIR)} (${Object.keys(loadMeta()).length} tracked files, from ${path.resolve(META_FILE)})\n` +
  `  videos             -> ${path.resolve(VIDEO_DIR)}\n` +
  `  projects           -> ${path.resolve(PROJECT_DIR)}\n` +
  `  chat attachments   -> ${path.resolve(MESSAGE_DIR)}\n` +
  `  trash              -> ${storage.trashDir}\n` +
  `  bot hosting        -> ${dbhosting.botsDir} (${dbhosting.restored} bot(s) restored)\n` +
  `  AI moderation      -> ${storage.moderationConfigured ? 'configured (mode: ' + storage.moderationMode() + ')' : 'not configured — set MODERATION_URL and MODERATION_KEY in .env to enable'}\n` +
  (DISCORD_REPORT_WEBHOOK
    ? '  reporting          -> Discord webhook configured'
    : '  reporting          -> DISCORD_REPORT_WEBHOOK not set — /report will return 503 until it is')
));
