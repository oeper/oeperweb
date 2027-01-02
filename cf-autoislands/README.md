# AutoIslands Discord bot

A Cloudflare Worker (`autoislands`, https://autoislands.oeper.workers.dev) between Discord and the AutoIslands macro (`Downloads/tree-macro`, `bot.py`).

- **Linking:** the macro asks `POST /pair` for a code, the person sends `/link CODE` to the bot. The PC keeps a key (`discord.txt`, secret); only its hash is stored here.
- **Commands:** Discord posts signed commands to `/discord`; they go to that person's own macros over a WebSocket (`/socket`, held by the `Hub` Durable Object, hibernating) and the answer is shown only to them. `/link /start /stop /status /perms /rejoin /updates /unlink`, and `/setup` (bot owner only: builds the channels in `src/server.js`, makes the invite).
- **Reports:** the macro posts to `/report`; they go to the person's DMs or to a channel they chose with `/updates` (needs Manage Channels there). Silent unless it is something the person wants a ping for.
- **Secret:** `DISCORD_BOT_TOKEN`, set only by the owner: `npx wrangler secret put DISCORD_BOT_TOKEN`. After setting it, open `/ready` once: it registers the commands and the interactions address with Discord, and shows the link to add the bot.
- **Test:** `node test/bot.test.mjs ../../tree-macro` (fake Discord, real worker and real `bot.py`, all local). **Deploy:** `npx wrangler deploy`.

## In other servers
Anyone can add the bot (`ADD` in `src/panel.js`, the `add` link of `/ready`): to a server, where it only asks to see channels and write in them (`GUEST` in `src/server.js`), or to their own account, which makes its commands work in every server and DM. `/setup` by someone who manages a server posts the buttons in that channel; in the owner's server the owner's `/setup` still builds the channels (`addAtHome` has the permissions for that). Answers are only shown to the person who asked. When it can't write in a report channel any more (403/404), the reports move to the DMs. Discord wants a bot verified before it can be in more than 100 servers.

## Online and roles
- `src/online.js` = the `Online` Durable Object: one open connection to Discord's gateway, all day, so the bot shows as online and hears who joins. It never hibernates: about 10,800 GB-s a day of the 13,000 the free account has for ALL its Durable Objects (epic AI's ledger too). If either ever runs into that limit, set `ONLINE = "off"` in `wrangler.toml` and deploy. `/ready` says `"bot": "online"`.
- `src/roles.js` = the roles: Owner, Moderator, Tester, Member (green, given to everyone who joins; checked again every 6 hours), Linked (comes and goes with the link), Bot (every bot). None has permissions. Bump `ROLES_MADE` to have `/ready` make new ones. The bot turned on its own "server members" switch (`flags` bit 15).

- `emoji/make.py` draws the server's emojis (`ai_*`) into `src/emojis.js`; `/ready` adds the missing ones once. Bump `EMOJIS_MADE` after adding any. The bot needs Discord's permission to manage expressions (`emojisFailed` in `/ready` says when it doesn't have it).

## One card per run
`src/card.js`: a PC's reports edit one message (`card:<pc>` in the hub) instead of piling up. A report the person wants a ping for is also a message of its own; crystallized iron pings replace the one before. When a run ends the card is posted again at the bottom and the old one deleted. A start within 3 minutes of a stop goes on in the same card. Test: `node test/card.test.mjs`.

## Ideas, tickets, feedback
`src/feedback.js`, the board in #feedback and `/feedback`. Ideas go to #ideas with votes, a thread and a Status button (owner and Moderator role). Tickets are private threads in #help, one open per person. Feedback goes to #inbox, which only the owner and Moderators see. Test: `node test/feedback.test.mjs`.

## Micro (the second-desktop edition)
**Free for now** (owner, 2026-12-31): `FREE_NOW = true` in `src/micro.js`. Everyone downloads it, and `/micro/free/<anything>` says true, so Micro skips the game pass, and the page downloads it from `GET /micro/download` (404 when it isn't free). To charge again: set it to false, bump `LOOK` in `src/server.js`, deploy, and put the price back on the page. The rest describes it with the pass on.

`src/micro.js`: the #micro board. It costs a Roblox game pass (2135952665, 229 Robux; `PASS`, `PRICE`), which Micro itself checks when it opens, so the bot doesn't. **Buy Micro** opens a private thread with the owner; **Give Micro** there (owner only) or `/micro to:@someone` (`back:True` takes it back) stores `micro:<user>` in the hub and gives the role; **Download mine** or `/micro` answers with the file. It is only in the private R2 bucket `autoislands-micro`: never commit it, this repository is public. New version: `npx wrangler r2 object put "autoislands-micro/AutoIslands Micro.exe" --file "../../autoislands-micro/AutoIslands Micro.exe" --remote`. Accounts that get in without the pass: `/micro roblox:<name or profile link>` (`back:True` takes it back, `list:True` shows them), kept in the hub as `microfree`; Micro asks `GET /micro/free/<user number>`. Nothing stops a buyer from passing the file on. Test: `node test/micro.test.mjs`.

## Emojis in messages
`src/icons.js` holds the ids of the bot's own copies (application emojis: they work in DMs and every server). `/ready` uploads new ones and shows their ids as `ownEmojis`.

## Buttons
`src/panel.js` draws the control panel, `press()` in `src/index.js` does what a button or dropdown asks. Ids are `<how>:<what>:<pc>` (p = change this panel, r = new panel, m = form). The hub only lets people reach their own PCs. `/ready` posts the board in #commands once (`board` in the hub).

## Live screen

`/screen` (or **Watch the screen** in the panel) = `src/live.js`: one DM whose picture the macro replaces every 5 seconds (`POST /screen`, JPEG, empty = nothing to see), for 30 minutes at most.
Always a DM, whatever place the reports go to. Only a PC's own account can start it, the answer `{on:false}` or deleting the message stops it, and no picture is stored.
The macro (1.0.15+) shows only the Roblox window unless "Let me see my whole screen too" is ticked on that PC. Watching in a call is not possible: Discord doesn't let bots send video, and user-account workarounds break its rules.
