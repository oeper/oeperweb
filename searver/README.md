# Searver community modules

`modules.json` is the catalog the Searver app shows under **Modules → Community** (it fetches
`https://oeper.dev/searver/modules.json`; a copy is bundled in the app for offline use).

A module is one server that runs inside Searver's Linux userland (Alpine, under proot), in its own folder
`/root/modules/<id>`. To add one, open a pull request that adds an entry to `modules.json`.

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | lowercase letters, digits and `-`; also the folder name |
| `name`, `tagline`, `description` | yes | shown in the app |
| `category` | no | Web, Files, Media, Security, Developer, Automation, Database, Monitoring, Games, Other |
| `author`, `homepage` (https), `license` | no | shown on the module's spec sheet |
| `install` | no | `sh` script run once with `set -e` in the module folder (use `apk add --no-cache ...` for packages) |
| `start` | yes | `sh` command that runs the server in the foreground (prefer `exec ...`) |
| `port` | no | the port it listens on; passed as `$PORT` |
| `params` | no | `[{ key, label, default, hint }]`, asked when installing, passed as environment variables |
| `ramMb`, `diskMb` | no | rough needs, shown before installing |
| `beta` | no | `true` until someone has run it on a real phone |

Every script also gets `$MODULE_DIR`. Rules for the catalog: no `curl | sh`, nothing outside the module folder except
read access to `/storage/emulated/0` when the module is about the person's own files, databases bound to `127.0.0.1`,
and a description that says how to reach it and what to secure. The app shows the full install script and start
command, and warns about risky patterns, before anything runs.

People can also make their own modules on the phone (**Modules → Build your own**) and share them as a `SRVM1:` code.
