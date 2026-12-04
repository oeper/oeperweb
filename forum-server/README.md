# Forum + personal file storage server

> **Moving this server to another computer (mini PC, laptop, VPS)?** See [MIGRATION.md](MIGRATION.md): `migrate.js` copies everything through a
> key-protected, time-limited door, and `pc/install-windows.ps1` / `pc/install-linux.sh` set the new machine up. Folder locations come from `paths.js`
> (override with `USER_FILES_DIR`, `VIDEO_DIR`, `PROJECT_DIR`, `MESSAGE_DIR`, ... in `.env`).

A tiny Node server backing `files.html` (personal cloud storage — anyone
signed in can upload; each account only sees its own files; owners see
everyone's for moderation) and the forum:

- **`/upload`** — forum post/comment attachments (any signed-in user, any
  file type, not just images) for `feed.html`. Not part of the per-account
  system below and never listed as a directory — only reachable via the
  exact URL a specific post/comment embeds. Capped by `MAX_ATTACHMENT_BYTES`
  (50MB).
- **`/upload-file`** — personal file uploads, saved into `USER_FILES_DIR`.
  Both signed-in and anonymous uploads accept files up to `MAX_UPLOAD_BYTES`
  (1GB). Files at or under each group's "permanent" threshold
  (`SIGNED_IN_PERMANENT_BYTES`, 50MB; `ANON_PERMANENT_BYTES`, 25MB) are kept
  forever; anything larger is still accepted but gets an `expiresAt`
  (upload time + `TEMP_FILE_LIFETIME_MS`, 2 hours) and is auto-deleted by
  `cleanupExpiredFiles` once it passes — see Temporary files below. Who
  uploaded each file is recorded in `file-owners.json` (a small local JSON
  "database" next to the script — gitignored, never committed, since it
  holds real users' emails). You don't have to sign in to use it —
  anonymous uploads are additionally capped at 10 files total per IP
  address, ever (tracked in `anon-uploads.json`, also gitignored). Anonymous
  uploads aren't tied to any account, so they never show up in
  `/my-files` — the URL returned at upload time is the only way to reach
  the file again. Signed-in uploads accept an optional `folder` form field
  (see Folders below); it's stored as a `folder` field on the file's
  `file-owners.json` entry.
- **`/my-files`** — requires sign-in. Returns the requesting account's own
  uploads (each with a `folder` field, `''` for root, and an `expiresAt`
  timestamp or `null` if permanent); owners get everyone's. Also returns
  `folders`: every folder the requester owns (just their own, unless
  they're an owner — then everyone's).
- **Temporary files** — any `/upload-file` upload over its group's
  permanent threshold gets deleted automatically 2 hours after upload, both
  the file on disk and its `file-owners.json` entry. `cleanupExpiredFiles()`
  runs on a 5-minute timer and once at server startup (to catch up on
  anything that expired while the server was off). There's no warning
  before deletion beyond what `files.html` shows up front at upload time
  (an "expires in Xh Ym" tag on the file card, or a "2h" badge next to an
  anonymous upload's link) — if you need a file kept, keep it under the
  permanent threshold or move/re-upload it before it expires.
- **`DELETE /docs/:name`** — requires sign-in; only the file's own uploader
  or an owner can delete it. Moves the file to the trash rather than erasing
  it — see "Storage console" below.
- **Folders** — a pure metadata concept, not real directories: every
  uploaded file still lands flat in `USER_FILES_DIR` under its generated
  filename, and a folder is just a path string (e.g. `Vacation/Beach`)
  attached to files and tracked separately so empty folders can exist.
  Stored in `user-folders.json` (gitignored, same pattern as
  `file-owners.json`). Path segments are limited to 1–40 chars each,
  `[A-Za-z0-9 _-()]` only, max 5 levels deep.
  - **`POST /folders`** — body `{ path }`. Creates the folder and any
    missing ancestor folders for the signed-in user.
  - **`DELETE /folders`** — body `{ path, email? }`. Deletes an empty
    folder (no subfolders, no files pointing at it) for the signed-in
    user; owners may pass `email` to delete another user's folder.
  - **`POST /move-file`** — body `{ filename, folder }`. Moves a file
    (your own, or anyone's if you're an owner) into a different folder —
    `folder: ''` moves it back to root. Target folder must already exist.
  - **`POST /rename-file`** — body `{ filename, name }`. Renames a file's
    display name (your own, or anyone's if you're an owner).
- **`/report`** — relays the forum's Report button to a Discord webhook,
  kept server-side so the webhook URL is never exposed in the site's public
  source (anyone who got hold of it could post arbitrary spam to your
  Discord channel)
- **`/upload-video`** — long-form video uploads for `videos.html`, any
  signed-in user. Saved into `VIDEO_DIR` (default
  `/storage/emulated/0/Download/forum` — same folder as forum attachments)
  and capped by `MAX_VIDEO_BYTES` (default 300MB — much higher than
  `MAX_ATTACHMENT_BYTES` since actual video blows past 10MB immediately).
  Title/description/votes live in Firestore (`videos` collection); this
  endpoint only stores the raw file and hands back a URL. Uploads run over
  your home connection's upload speed through the Cloudflare Tunnel, so a
  300MB file can take a while — that's a bandwidth reality, not a bug.
- **`/upload-project`** — project uploads for `projects.html`, any
  signed-in user. Saved into `PROJECT_DIR` (default
  `/storage/emulated/0/Download/projects`), capped by `MAX_PROJECT_BYTES`
  (default 100MB).
- **`/upload-message`** — chat attachments for `messages.html` (currently
  just voice messages), any signed-in user. Saved into `MESSAGE_DIR`
  (default `/storage/emulated/0/Download/messages`), capped by
  `MAX_MESSAGE_BYTES` (default 20MB).

## Discord bot hosting (`/dbhosting`)

`dbhosting.js` runs Discord bots (Node.js or Python) as child processes of this
server, managed from the **oeper.dev/dbhosting** page. It only accepts the
owner accounts, emails an owner has allocated credits to, and any in
`DBHOSTING_ALLOWED_EMAILS` (comma-separated), because hosting a bot means
running uploaded code on the phone. Non-owners only ever see their own bots.

- Bots live in `dbhosting-bots/<id>/` (gitignored); each gets its own `.env`
  (write-only from the page) and sees only that, never this server's env.
- The entry file is detected: `package.json` start script, then `index.js` /
  `bot.js` / `main.js`, then `main.py` / `bot.py`. Zip uploads are extracted
  (needs `pkg install unzip`); "install" runs `npm install` / `pip install -r`.
- Crashed bots restart with backoff (gives up after 8 quick crashes). Bots that
  were running when the server stopped are started again on boot.
- **Bot maker** (no code): "create" on the page can make a *bot maker* bot instead of an upload slot (`kind: 'maker'`).
  Its folder holds only `bot.config.json` (the config) and a two-line `index.js` that requires the shared engine
  `bot-engine/index.js`, so discord.js is installed ONCE in `forum-server/node_modules` (`npm install` in this folder)
  and no per-bot install is needed. Config: ready-made commands (ping, help, avatar, userinfo, serverinfo, coinflip,
  roll, eightball, poll, say), up to 25 custom `/commands` with reply text, up to 50 auto-replies (contains / word /
  exact / starts), welcome + goodbye messages, auto-role, moderation (/kick /ban /timeout /purge, permission-gated,
  role-hierarchy checked, optional log channel). Reply text supports `{user} {username} {server} {channel} {count}`;
  mentions are never parsed (`allowedMentions: {parse: []}`). Presets: blank, welcome, moderation, fun, support.
  The engine only requests the intents the enabled features need (Message Content for auto-replies, Server Members for
  welcome/auto-role) and explains in the log if Discord refuses or the token is bad. Shared validation lives in
  `bot-engine/logic.js` (used by both the server routes and the engine), so a config that saves also runs.
  The token is saved through the normal write-only `.env` (`DISCORD_TOKEN`). The Discord status helper
  (`dbhosting-presence.js`) works for maker bots too (it resolves the shared discord.js via `DBHOSTING_ENGINE`).
  Routes: `GET /dbhosting/api/maker/presets`, `GET`/`PUT /dbhosting/api/bots/:id/maker` (maker bots only; PUT validates
  first and never overwrites a good file with a bad one). The page's "maker" tab also builds the invite link with only
  the permissions the enabled features need. Power users can replace `index.js` in the files tab to turn it into a code bot.
- **Settings tab** (per bot, stored in `dbhosting-state.json` under `settings`): rename, an
  auto-restart-on-crash switch, and the bot's **Discord status**: presence (online / idle /
  do not disturb / invisible) plus up to 10 activities (playing, watching, listening,
  competing, streaming + link, custom), rotated every N seconds (min 20, Discord's limit).
  Discord presence is sent over the bot's own gateway connection, so `dbhosting-presence.js`
  is preloaded into every Node bot (`NODE_OPTIONS=--require`), patches discord.js's
  `Client#login` (works for `require` and `import`), and applies `dbhosting-bots/<id>.presence.json`
  once the client is ready, watching the file so a saved change reaches a running bot in
  ~3 s. It writes `<id>.presence.json.applied` so the page can show what was applied. It
  does nothing unless "set the bot's status from here" is on, skips npm/npx, and a bot that sets
  its own presence in code can override it. Python/other bots get `BOT_STATUS`,
  `BOT_ACTIVITY_TYPE`, `BOT_ACTIVITY_TEXT`, `BOT_ACTIVITIES` (JSON) as env vars at start.
  Routes: `GET`/`PUT /dbhosting/api/bots/:id/settings`.
- **Public status.** `GET /dbhosting/api/status` needs no sign-in and returns only counts
  (`bots`, `running`, `slots`, `maxSlots`, no names or owners); `status.html` shows it as "discord bot hosting".
- **Credits & quota.** Bots are billed per minute while running: size (1, 2 or 4
  slots of `DBHOSTING_NODE_MEMORY_MB`, default 192 MB) × `DBHOSTING_CREDITS_PER_SLOT_DAY`
  (default 10 credits/day per slot). An account's quota is `added - used` in
  `dbhosting-credits.json` (gitignored); at zero its bots are stopped and start
  again automatically once an owner allocates more. Owner accounts' bots are free. Credits
  are added by an owner allocating them (this also approves the email); there is no way for users
  to buy or top up themselves, and oeper.dev has no currency of its own any more.
- Limits: `DBHOSTING_MAX_BOTS` (15 total), `DBHOSTING_MAX_BOTS_PER_USER` (3),
  `DBHOSTING_MAX_SLOTS` (20 running at once), `DBHOSTING_DIR` to move the bots folder.

## Storage console, quotas, trash & AI moderation

Everything below lives in `storage-admin.js` and is managed from the
owner-only **`/storage`** page on the site (linked from `/admin`). It builds
on the same `file-owners.json` metadata as everything above — it adds
`sha256`, `mod` (scan result) and `quarantined` fields to each file's entry.

- **Per-user quotas.** Everyone gets `defaultQuotaBytes` (2 GB unless changed
  in the console); owners can give any email a custom limit, or 0 to block
  uploads. `/upload-file` rejects an upload that won't fit — first from the
  declared `Content-Length` (before the body is read), then again with the
  real size. `/my-files` now returns `usage: { used, limit }` (limit is
  `null` for owners), which `files.html` shows as a usage bar. Owners are
  always unlimited.
- **Suspensions and strikes.** A suspended account can't upload anywhere
  (files, forum attachments, videos, projects, chat). Each flagged upload adds
  a strike; set `autoSuspendStrikes` in the console to suspend automatically
  at N strikes (0 = off).
- **Blocked file types.** Non-owners can't upload the extensions in
  `blockedExtensions` (default: exe, scr, bat, cmd, com, msi, vbs, ps1, jar).
- **Trash.** `DELETE /docs/:name` (and the console's delete) moves the file to
  `USER_FILES_DIR/.oeper-trash` (or `TRASH_DIR`) for `trashRetentionDays`
  (default 14) instead of erasing it, so an accidental delete or a wrong
  moderation call is recoverable. Its public link stops working immediately.
  Set retention to 0 for immediate, permanent deletes. Expired *temporary*
  uploads (see above) are still deleted outright.
- **Banned files.** "Delete + ban" in the console records the file's SHA-256:
  every other copy is removed and any future upload of the same bytes is
  deleted automatically after it's hashed.
- **Audit log.** Uploads, deletes, moderation decisions, and every admin
  action are appended to `audit-log.jsonl` (rotated at 5 MB) and shown in the
  console's activity tab.
- **AI content moderation.** After each `/upload-file` upload the server
  hashes the file, then — if configured — sends images (≤ 6 MB) and text files
  (first 200 KB) to the Cloudflare Worker's `/api/moderate` endpoint
  (`cf-ai-worker/`): text goes through Llama Guard, images through the same
  vision model the chat uses. Modes (console → settings): **quarantine**
  (flagged files are hidden from `/docs` with HTTP 451 until an owner
  approves them, and appear in the console's *review* tab), **flag** (mark for
  review only), or **off**. "Severe" hits are quarantined in either scanning
  mode. Videos, PDFs and archives aren't scanned yet, and there's a few
  seconds between upload and scan during which a file is publicly reachable.
  Only `files.html` uploads are covered — forum attachments, videos, projects
  and chat media aren't scanned.

  **Setup** (until both env vars are set the server just skips scanning):

  1. Pick a long random secret and give it to the Worker, then redeploy:

     ```sh
     cd cf-ai-worker
     npx wrangler secret put MODERATION_KEY
     npx wrangler deploy
     ```

  2. Put the same secret and the Worker's URL in `forum-server/.env` on the
     phone (this is the `workers.dev` or custom-domain address from the
     Worker's own README, plus `/api/moderate`):

     ```sh
     MODERATION_URL=https://oeper-ai.<your-subdomain>.workers.dev/api/moderate
     MODERATION_KEY=the-same-secret
     ```

  3. Restart the server; the startup log should say
     `AI moderation -> configured (mode: quarantine)`. In the console's
     overview tab, **scan existing files** checks everything uploaded before
     moderation was on.

  The `/admin/*` endpoints (all owner-only, same Firebase-token check as the
  rest): `overview`, `users`, `user`, `files`, `files/action`, `raw/:filename`,
  `scan-unscanned`, `trash`, `trash/action`, `settings`, `unban-hash`, `audit`.
  State files (`storage-settings.json`, `user-settings.json`, `trash.json`,
  `audit-log.jsonl`) sit next to the script and are gitignored; `DATA_DIR`
  moves them elsewhere.

**Privacy note:** `USER_FILES_DIR` defaults to `/storage/emulated/0/Documents`
directly. For regular signed-in users, `/my-files` only ever returns entries
recorded in `file-owners.json`, filtered to their own email — never a raw
directory listing. **Owners are the exception:** their `/my-files` response
is topped up with a real `fs.readdirSync` of `USER_FILES_DIR`, so any file
physically sitting in that folder shows up in `files.html`'s "Everyone's"
view even if it was never recorded in `file-owners.json` (uploaded before
tracking existed, dropped in manually, or a write that landed on disk but
whose metadata save failed) — shown with an "Unknown owner" label since
there's no record of who put it there. This is intentional: owners are
responsible for managing the phone's storage and need to actually see
what's on it. The residual risk this creates: `/docs/:filename`
static-serves the whole folder, so a pre-existing file in Documents with a
guessable name would technically be fetchable by URL if someone guessed it
— and now an owner browsing the "Everyone's" view would also see it listed
outright. If that matters to you, point `USER_FILES_DIR` at a dedicated
subfolder instead (see below).

It's meant to run **on your Android phone** via Termux, exposed to the
internet with a Cloudflare Tunnel — no cloud bill, no server to maintain
elsewhere.

**Trade-off to know going in:** uploads, file hosting, and reports only work
while your phone is on, connected, and running this server. If the phone
dies or the app gets killed, forum attachments and hosted file links break,
and reports silently fail (with a clear error shown to whoever tried) until
it's back up.

## 1. Install Termux

Get it from [F-Droid](https://f-droid.org/packages/com.termux/), not the Play
Store version (that one is outdated and no longer updated).

## 2. Install Node.js and git

In the Termux terminal:

```sh
pkg update && pkg upgrade
pkg install nodejs git
```

## 3. Get this folder onto your phone

```sh
git clone https://github.com/oeper/oeperweb.git
cd oeperweb/forum-server
npm install
```

## 4. Install cloudflared and start a tunnel

```sh
pkg install cloudflared
cloudflared tunnel --url http://localhost:8787
```

This prints a random URL like `https://random-words-here.trycloudflare.com`.
That's your public upload endpoint for now. It changes every time you restart
the tunnel — if you want a permanent one instead (e.g. `files.oeper.dev`),
that needs a free Cloudflare account with your domain's DNS on Cloudflare;
ask if you want to set that up later.

## 5. Start the server

Recommended: create a `.env` file in `forum-server/` (gitignored, never
committed) instead of typing config on the command line every time — see
"Persistent config with .env" below. With that in place, starting the
server is always just:

```sh
cd oeperweb/forum-server
node upload-server.js
```

Or, without a `.env` file, pass it inline for that one run:

```sh
cd oeperweb/forum-server
PUBLIC_BASE_URL=https://random-words-here.trycloudflare.com node upload-server.js
```

Replace the URL with whatever `cloudflared` printed in step 4. The startup
log prints every resolved directory path and how many files are tracked in
`file-owners.json` — check it after every restart; if a number looks
wrong (e.g. 0 tracked files when you know you've uploaded plenty), the
server is very likely reading config or metadata from the wrong place
(e.g. a stray second clone of this repo) rather than actually missing data.

## An interface for all this — aio.sh

Typing `git pull`, editing `.env`, `pkill`ing and restarting by hand every
time is exactly what `aio.sh` automates, but as a menu instead of a
one-shot script:

```sh
cd oeperweb/forum-server
chmod +x aio.sh      # first time only
./aio.sh
```

It shows whether the server and the Cloudflare tunnel are running, your
`.env`'s `PUBLIC_BASE_URL`, and disk space, then lets you start/stop/restart
either, pull the latest code, tail the server's log live, edit `.env`, and
look up recent uploads (who uploaded what, to where, with a link — see
"Upload logs" below; this runs `view-uploads.js` for you). The server is
started in the background with its output going to `forum-server/server.log`
so it survives you closing the menu, and `pkill -f upload-server.js` (same
as before) stops it.

Starting the tunnel from the menu needs a `TUNNEL_TOKEN=` line in `.env`
(the token from your Cloudflare Zero Trust dashboard for this tunnel) —
without one it tells you the manual command instead of guessing.

**A one-tap home-screen icon**, via the separate Termux:Widget app (F-Droid,
same source as Termux): see the setup steps at the top of
`shortcuts/start-oeper-server.sh`. Tapping the icon pulls, restarts the
server, and starts the tunnel if it isn't already running — the same
sequence as `aio.sh`'s Restart, without opening a terminal at all.

**A web view of all this** already exists at `/storage` on the site
(owner-only — see "Storage console" above) — status, users, files, trash,
settings, and the same upload log with clickable links, from any browser,
not just on the phone.

## Private and public files (`file-access.js`)

Everything under `/docs` (oeper.dev/files, USER_FILES_DIR) is **private by default**. `file-owners.json` entries carry `access: 'private' | 'public'`.
A private file only opens through a signed link, `/docs/<name>?exp=<ms>&sig=<hmac>` (HMAC-SHA256 of name+exp with the server's secret; `FILE_LINK_SECRET` in
`.env`, otherwise a random one is created once in `file-link-secret.txt`, gitignored; changing it invalidates every link), because an `<img>`/`<video>`
can't send an Authorization header. The server hands those links out: `/my-files` (12 h), the `/upload-file` answer, `/admin/*` (owner console previews) and
`POST /file-link {filename, hours}` (a link to give to someone, default 7 days, max 30; the plain link when the file is public). Public files keep the plain link.
Rules: new signed-in uploads are private unless the form field `access=public` is sent (files.html sends the person's `oe-files-default-access`
setting, synced; the One suite's "share a copy" sends public on purpose); entries with no `access` field (uploaded before this) stay public so shared links keep
working; anonymous uploads are public; One suite documents (`oneApp`) and any file in the folder that was never recorded (a stray file in Documents) are ALWAYS private.
`POST /file-access {filenames:[…] | all:true, access}` switches the caller's own files (settings has "make all my existing files private"). Private files are
served with `Cache-Control: private`. The posts/video/message routes (`/files`, `/videos`, `/projects`, `/messages-media`) are unchanged and public by link.

## Not storing the same file twice

Every upload endpoint (`/upload`, `/upload-video`, `/upload-project`,
`/upload-message`, `/upload-file`) hashes the file after it's written and
checks `dedupe.js`'s index (`content-hashes.json`) for a file already known
to have those exact bytes — anywhere on the server, not just the same
endpoint. If one's found, the just-written duplicate is replaced with a
hard link to it instead of kept as a second copy, so attaching the same
image to two feed posts, or sending the same voice clip in two chats, only
uses the disk space once. Every endpoint's response and every other
feature (deleting one of the copies, moderation, quotas — each upload still
gets its own metadata entry, filename and URL) is unaffected either way.

This only actually saves space when the filesystem supports hard links.
Android's shared storage (`/storage/emulated/0`, the default for every
`*_DIR`) commonly does not — a FUSE mount that refuses them outright — in
which case this silently falls back to a normal full copy and every upload
still works exactly as before. The startup log doesn't say which case
you're in (it depends on where `*_DIR` points, not just the OS); check for
`dedupe: hard links work here` or `dedupe: hard links are not available`
the first time two duplicate files are actually uploaded.

## Upload logs — who uploaded what, and where

Every upload endpoint (`/upload`, `/upload-video`, `/upload-project`,
`/upload-message`, `/upload-file`) now records who uploaded, the original
filename, its size, which of those five destinations it went to (plus the
folder, for a personal file), and its public URL — in the same
`audit-log.jsonl` the storage console's Activity tab already read for
moderation/admin actions (see "Storage console" above).

- **On the phone**: `node view-uploads.js` (or `aio.sh`'s "Recent uploads"),
  optionally `node view-uploads.js 50 --user someone@example.com` or
  `--dest video`.
- **From a browser**: `/storage` → Activity → the "uploads only" checkbox,
  or filter the action dropdown to "uploaded". Each entry's filename links
  straight to the file.

## Network exposure and request limits (2026-12-05)

- The server listens on **127.0.0.1 only** (and `::1` when the machine has IPv6). cloudflared runs on the same machine, so the public site
  is unaffected, but nobody else on the Wi-Fi can reach port 8787 directly. Set `LISTEN_HOST=0.0.0.0` in `.env` only if the tunnel runs
  on another computer.
- `trust proxy` is `loopback`: the visitor address in `X-Forwarded-For` is believed only when it comes from this machine (the tunnel).
- `rate-limit.js`: per visitor, at most `RATE_WRITES_PER_MIN` (default 90) POST/PUT/PATCH/DELETE requests and `RATE_REMOTE_PER_MIN`
  (default 240) requests to `/searver-remote` a minute; over that, 429 with `Retry-After`. Plain GETs (pages, files, thumbnails) are
  not counted. `0` turns a limit off.
- `GET /app-release/<app>/download` was removed: epic AI downloads come from GitHub releases.

## Persistent config with .env

Typing `PUBLIC_BASE_URL=...` (and any other overrides) by hand on every
restart is easy to forget, easy to fat-finger, and impossible to verify
after the fact — this bit us once already (a restart that omitted
`USER_FILES_DIR` would have silently pointed at the default folder instead
of a customized one). Instead, create `forum-server/.env` (gitignored) with
whatever of these you actually need:

```sh
PUBLIC_BASE_URL=https://fs.oeper.dev
# USER_FILES_DIR=/storage/emulated/0/Documents
# UPLOAD_DIR=/storage/emulated/0/Download/forum
# VIDEO_DIR=/storage/emulated/0/Download/forum
# PROJECT_DIR=/storage/emulated/0/Download/projects
# MESSAGE_DIR=/storage/emulated/0/Download/messages
# OWNER_EMAILS=you@gmail.com,other@gmail.com
# DISCORD_REPORT_WEBHOOK=https://discord.com/api/webhooks/...
# MODERATION_URL=https://oeper-ai.<subdomain>.workers.dev/api/moderate
# MODERATION_KEY=long-random-secret   (same value as the Worker's MODERATION_KEY secret)
# TRASH_DIR=/storage/emulated/0/Documents/.oeper-trash
# TUNNEL_TOKEN=your-cloudflare-tunnel-token   (only used by aio.sh / the home-screen shortcut, to start cloudflared for you)
```

`upload-server.js` loads this file automatically on startup (no `dotenv`
package needed — it's a ~15-line loader built into the script). Real shell
env vars always take priority over `.env`, so `FOO=bar node upload-server.js`
still overrides whatever `.env` says for that one run.

## 6. Wire it into the site

Copy that same tunnel URL and send it — it goes into `SERVER_ENDPOINT` near
the top of `shared/account.js` (currently `https://fs.oeper.dev`, a named
tunnel hostname — see below).

## Storing uploads in shared storage (visible in the Files app)

`UPLOAD_DIR` defaults to `/storage/emulated/0/Download/forum` — regular
shared storage, visible in the Files app, gallery, or a computer plugged in
over USB — rather than Termux's private app storage. This needs a one-time
storage permission grant:

```sh
termux-setup-storage
```

Uploaded attachments then show up at **Internal storage → Download → forum**
in the Files app. Only downside: shared storage is slightly slower to write
to than Termux's own storage, which won't matter at this scale.

Override with an env var if you want it elsewhere:

```sh
UPLOAD_DIR=/storage/emulated/0/Documents/forum PUBLIC_BASE_URL=https://your-tunnel-url node upload-server.js
```

## Who has extra moderation power

`OWNER_EMAILS` in `upload-server.js` defaults to `sanhackerman@gmail.com,taejiding@gmail.com`
— keep it in sync with `OWNER_EMAILS` in `shared/account.js` and `isOwner()`
in `firestore.rules`, since those are the three places this list is
enforced. Owners can see and delete every account's files via `files.html`'s
"Everyone's" toggle; everyone else only sees and manages their own. Override
the list without editing the file:

```sh
OWNER_EMAILS=you@gmail.com,other@gmail.com PUBLIC_BASE_URL=https://your-tunnel-url node upload-server.js
```

## Changing where personal files land

`USER_FILES_DIR` defaults to `/storage/emulated/0/Documents` — see the
privacy note above. You'll need `termux-setup-storage` (see above) so Termux
can write to shared storage at all. Override with an env var:

```sh
USER_FILES_DIR=~/storage/downloads/files PUBLIC_BASE_URL=https://your-tunnel-url node upload-server.js
```

## Anonymous upload limits

Anonymous `/upload-file` uploads are capped by `ANON_UPLOAD_LIMIT` in
`upload-server.js` (default 10 files per IP address, tracked forever in
`anon-uploads.json`) — there's no separate file-size cap for anonymous vs.
signed-in; both share `MAX_UPLOAD_BYTES` (1GB) and `ANON_PERMANENT_BYTES`
/`SIGNED_IN_PERMANENT_BYTES` decide what's temporary (see Temporary files
above). There's no env var for any of these — edit the constants directly
if you want different limits.

## Setting the Discord report webhook

`DISCORD_REPORT_WEBHOOK` is **not** hardcoded anywhere in `upload-server.js`
— it only ever comes from the environment (a real webhook URL used to sit
in the source as a fallback default, which meant it was sitting in this
repo's public git history the whole time; if that's how you found this
note, that webhook is burned — delete it in Discord's channel integration
settings and create a fresh one). Set it via `.env` (see above) or inline:

```sh
DISCORD_REPORT_WEBHOOK=https://discord.com/api/webhooks/... PUBLIC_BASE_URL=https://your-tunnel-url node upload-server.js
```

Without it set, `/report` responds with a clean 503 instead of posting
anywhere — the server logs this plainly on startup too.

## Putting it all together

`UPLOAD_DIR` (forum attachments → Download/forum) and `USER_FILES_DIR`
(personal files → Documents) both already default to sensible shared-storage
locations, so most of the time the only thing you need to set is your
current tunnel URL:

```sh
PUBLIC_BASE_URL=https://your-tunnel-url node upload-server.js
```

## AI proxy (ai.html / ai2.oeper.dev)

`ai-proxy.js` is a **separate script and process** from `upload-server.js` —
run it alongside, not instead of, the upload server. It backs `ai.html`, a
small chat UI that talks to an OpenAI-compatible model server (`AI_UPSTREAM`,
default `https://ai.oeper.dev` — LM Studio running on a PC, exposed publicly
via its own Cloudflare Tunnel), itself exposed publicly at `ai2.oeper.dev`.
Two separate public hostnames: `ai2.oeper.dev` is this proxy (what `ai.html`
actually calls), `ai.oeper.dev` is the model host it forwards to.

**This endpoint has no sign-in and no API key, by design** — anyone with the
URL can chat with the model, no account required. That's a deliberate
trade-off, not an oversight. Since the model is small and modestly hosted,
the proxy protects it with a few limits instead of authentication:

- Only one generation in flight at a time — a second request while one is
  running gets a `429` asking it to retry shortly, rather than both crawling
  along together.
- Per-IP rate limit: `RATE_LIMIT_MAX` (default 20) requests per
  `RATE_LIMIT_WINDOW_MS` (default 10 minutes).
- `MAX_MESSAGES` (40) and `MAX_MESSAGE_CHARS` (4000) cap how much a single
  request can contain, and `MAX_TOKENS` (1024) caps how much the model is
  asked to generate back.

These are constants at the top of `ai-proxy.js`, not env vars — edit them
directly if you want different limits.

`AI_MODEL` is still the default/fallback model, used whenever a request
doesn't specify one. `ai.html`'s dropdown leads with **`GET /api/models`**
— models actually loaded into memory right now, via LM Studio's own
extended API (`AI_UPSTREAM/api/v0/models`, not the plain OpenAI-compatible
`/v1/models`, which lists the whole downloaded inventory regardless of
what's using RAM). This proxy never causes anything to load — it only
reports LM Studio's own `"state": "loaded"` field, so you stay in full
control of what's active and how much RAM is in use. The
`config/aiModels` Firestore doc (`{ models: [{id, label}, ...] }`,
editable in real time from `admin.html`'s "AI Models" section — no
restart needed, reaches any open `/ai` tab instantly via `onSnapshot`)
merges in afterward as extra entries, for models worth offering even when
not currently loaded. The selected model id is sent as `model` in the
`/api/chat` request body and forwarded to `AI_UPSTREAM` as-is;
`ai-proxy.js` has no Firebase access, so it can't validate a
Firestore-sourced id — picking one that isn't loaded just gets whatever
error the upstream returns.

`ai.html` (branded "epic AI" in the UI) also has: multiple chats
(localStorage only, since this page has no sign-in — nothing here is
synced across devices), a `[[Button label]](url)` markdown flavor
matching feed.html/messages.html plus real fenced ``` code-block
rendering, a collapsible "Show thinking" block for reasoning-model output
(either a separate `reasoning_content` stream field or an inline
`<think>` tag — both are supported), and image attachments. Attachments
upload through the same unauthenticated `/upload-file` path files.html's
anonymous flow uses (25MB permanent / up to 1GB temporary, same limits —
see the Personal file storage section above), then get sent to the model
as an image URL in OpenAI's vision message format — `/api/chat` accepts
array-shaped `content` for this now, not just plain strings.

### Running it

Like `upload-server.js`, this loads a `.env` file next to it (gitignored)
if one exists — put `AI_UPSTREAM` (and `AI_MODEL`/`PORT` if you want to
override those) there once instead of retyping it on every restart:

```sh
# forum-server/.env
AI_UPSTREAM=http://localhost:6691
AI_UPSTREAM_API_KEY=whatever-lm-studio-shows-you
```

`AI_UPSTREAM` can be a `localhost` URL if this script runs on the *same*
machine as the model server (simplest — no tunnel hop for that internal
call), or a public tunnel URL if it runs elsewhere, same idea as
`upload-server.js`'s `USER_FILES_DIR`. `AI_UPSTREAM_API_KEY` is optional —
only needed if the model server has its own API-key requirement turned on
(LM Studio: Developer tab → Server Settings). Worth keeping that on if
`AI_UPSTREAM` is itself a public tunnel URL, since it stops anyone who
finds *that* URL from hitting the model directly and bypassing every limit
this proxy enforces. Sent as `Authorization: Bearer <key>`; omitted
entirely when blank.

```sh
cd oeperweb/forum-server
node ai-proxy.js
```

Or without `.env`, inline for a single run:

```sh
AI_UPSTREAM=http://localhost:6691 AI_UPSTREAM_API_KEY=... node ai-proxy.js
```

It listens on `PORT` (default `8788`) locally. `AI_UPSTREAM` just needs to
be *reachable* from wherever this script runs — it doesn't need to be on
the same device or network as the model host, since it's now a public
tunnel URL rather than a LAN IP.

### Exposing it at ai2.oeper.dev

This needs a second **Public Hostname** on the same Cloudflare Tunnel you
already set up for `fs.oeper.dev` (Zero Trust dashboard →
Networks → Tunnels → your tunnel → Public Hostname → Add a public
hostname): hostname `ai2`, domain `oeper.dev`, service
`http://localhost:8788`. One `cloudflared` connector can carry as many
public hostnames as you add this way, so you don't need a second tunnel or
a second `cloudflared` process — the same one already running for the
upload server covers this too.

## Keeping it running

Android will kill background apps to save battery. To reduce that:

- Run `termux-wake-lock` in the Termux session before starting the server
- Keep Termux's notification visible (don't swipe it away)
- Disable battery optimization for Termux in Android settings

## Changing the size limits later

Four constants in `upload-server.js` control files.html's upload limits:
`MAX_UPLOAD_BYTES` (1GB, hard cap for both signed-in and anonymous),
`SIGNED_IN_PERMANENT_BYTES` (50MB) and `ANON_PERMANENT_BYTES` (25MB, the
"kept forever" thresholds — see Temporary files above), and
`TEMP_FILE_LIFETIME_MS` (2 hours). `files.html` has matching client-side
copies (`MAX_UPLOAD_BYTES`, `SIGNED_IN_PERMANENT_BYTES`,
`ANON_PERMANENT_BYTES`) purely so it can show accurate "this file will be
temporary" notices before uploading — the server enforces the real limits
regardless, so if these drift out of sync the site will just show a
slightly wrong notice, not actually let anything oversized through. Update
both sides to keep the notices accurate, restart the server, and push
`files.html`.

## Epicenter app files (`epicenter-files.js`)

oeper.dev/epicenter keeps every community app on this server. `PUT /epicenter/files/<app id>/<file name>` (Firebase sign-in token or an `epk_` publish key
in `Authorization: Bearer`) stores the file under `epicenter-files/<id>/` (gitignored) and writes `<file name>.json` (versionName, versionCode, size, sha256,
notes from the `x-version-name` / `x-version-code` / `x-notes` headers) next to it; `GET` is public, `DELETE` needs the same auth. Who may use an id is decided
by the Epicenter worker (`POST /api/epicenter/upload-check`); the first uploader of an id is remembered in `epicenter-files/<id>/.owner`. `.env`:
`EPICENTER_API` (default the production worker), `EPICENTER_MAX_BYTES` (per file, default 100 MB, which is also Cloudflare's upload limit through the tunnel;
site owners get 500 MB but the tunnel still caps it), `EPICENTER_APP_MAX_BYTES` (per app, default 1 GB). Needs Node 18+ (global `fetch`). `git pull` + restart to enable.
