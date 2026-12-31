# oeper cloud control plane

Cloudflare Worker `oeper-cloud` at `cloud-api.oeper.dev`. The console is `cloud.html` (oeper.dev/cloud),
hosts run `cloud-agent/agent.mjs`.

- `Control` Durable Object (SQLite): hosts, instances, usage, access, API keys, activity, and one WebSocket per
  online host.
- `Relay` Durable Object, one per open window: pipes the browser's WebSocket to the host's. Each side gets a
  one-time ticket that lasts 60 s.

No secrets to set. Sign-in is the site's Firebase token (checked by `cf-ai-worker/src/auth.js`); owners are its
`OWNER_EMAILS`. Host tokens and API keys are stored only as SHA-256.

## Who may do what

Owners: everything. People added under Access: desktops only, only on shared hosts that put each desktop in a
container, within their instance count and monthly hours. Phones are owner-only (a phone can't be wiped between
people). Running instances stop after their idle time.

## API

`Authorization: Bearer ock_...` (make a key under API keys), JSON in and out, base `https://cloud-api.oeper.dev/v1`.

| Call | Does |
|---|---|
| `GET me` | your limits and hours used |
| `GET hosts`, `POST hosts {name}`, `PATCH hosts/:id {name,shared}`, `DELETE hosts/:id[?force=1]` | hosts (owners; POST returns the token once) |
| `GET instances`, `GET instances/:id` | list, one |
| `POST instances {name,kind,host?,size?,idleMinutes?,serial?,tz?}` | create; kind `desktop` or `phone`, size `small`/`medium`/`large` |
| `POST instances/:id/start`, `.../stop`, `.../connect` | run it; `connect` returns `{session,ticket}` for `/v1/relay?s=&side=client&t=` |
| `DELETE instances/:id[?force=1]` | delete (force: forget it although its host is offline) |
| `GET keys`, `POST keys {label}`, `DELETE keys/:id` | API keys |
| `GET activity` | what happened |
| `GET access`, `PUT access/:email {instances,hours}`, `DELETE access/:email` | other people (owners) |

## Develop

```
npm run dev          # http://127.0.0.1:8790 with test sign-in
npm test             # end to end, with a pretend host
npm run deploy
```

To point the console at it, open the static site on localhost and set
`localStorage['oc-dev'] = '{"api":"http://127.0.0.1:8790","as":"<owner email>"}'`.

`wrangler dev`'s own proxy sometimes exits with "Network connection lost" when a browser drops a request; start
it again.
