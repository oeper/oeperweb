# oeper cloud host agent

Turns a machine into a host for [oeper.dev/cloud](https://oeper.dev/cloud). One file (`agent.mjs`), no
dependencies, Node 22 or newer. It connects **out** to the control plane, so no ports are opened and no
router setup is needed.

Add the host in the console (Hosts > Add host), then run the command it gives you. The token is shown once.

## Kinds of host

| Host | Desktops | Phones | Walled off from the host? |
|---|---|---|---|
| Searver (Android phone or tablet) | yes, XFCE | over wireless adb | **no** |
| Linux with Docker + the image | yes, one container each | yes | yes |
| Linux with TigerVNC + XFCE | yes | yes | **no** |
| Windows or macOS | no | yes | n/a |

A host that is not walled off is for the owners only: anything in the desktop can read what the host's
user can read (on Searver that includes the server's `.env`). The control plane refuses to share such a host.

## Settings

| Variable | Meaning | Default |
|---|---|---|
| `OEPER_CLOUD_TOKEN` | host token from the console | required |
| `OEPER_CLOUD_URL` | control plane | `https://cloud-api.oeper.dev` |
| `OEPER_CLOUD_DATA` | where desktops keep their files | `~/.oeper-cloud` |
| `OEPER_CLOUD_DESKTOP` | `auto`, `docker`, `process`, `off` | `auto` |
| `OEPER_CLOUD_DEVICES` | adb serials offered as phones, comma separated | none |
| `OEPER_CLOUD_ADB` | path to adb | `adb` |
| `OEPER_CLOUD_SCRCPY` | path to scrcpy-server 3.3.4 | downloaded, checksum checked |

Only the devices named in `OEPER_CLOUD_DEVICES` are ever touched, even if adb sees more.

## Linux with walled-off desktops

```
docker build -t oeper-desktop:1 .
sudo sh lan-block.sh        # desktops keep the internet but not your home network; run again after a reboot
OEPER_CLOUD_TOKEN=och_... node agent.mjs
```

Then turn on sharing for that host in the console.

## Searver notes

The console's import code installs everything (about 1.2 GB). Things that differ under proot:

- Image loading and Firefox run without their own sandboxes, because proot has none to offer. Firefox shows a
  yellow warning bar.
- On Linux older than 5.8 the installer compiles `faccessat-fix.c`; without it the XFCE menu and dock are empty.
- It is slow to open programs (10-40 s on a mid-range phone).

## Phones

Use a spare phone with nothing personal on it: its whole screen is streamed, notifications included. Turn on
USB or wireless debugging and accept the host's key once. With Android 11+ "Wireless debugging" the host must be
paired first (`adb pair ip:port`, once, on the host; on Searver use its Terminal). The console's viewer sends taps, swipes, typing,
back/home/recents, volume, power and clipboard. No audio.

## Not tested yet

The container driver (`Dockerfile`, `lan-block.sh`) has never been run on a real Docker host.
