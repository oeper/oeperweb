# multiscrcpy

View and control the Android devices connected to a Windows PC in one window, with [scrcpy](https://github.com/Genymobile/scrcpy) and adb.
Download: https://oeper.dev/multiscrcpy/multiscrcpy.exe (needs scrcpy: unzip it next to the exe, or in Downloads / Desktop, or press "Find scrcpy...").

- live device list (USB, Wi-Fi, emulators), one entry per device; several screens side by side inside the window
- "Go wireless": no cable needed after that. multiscrcpy reconnects by itself; after a device restarts, plug it in once
- adb terminal per device, screenshot, record, install APK (or drop it on the window), send files
- app manager (open, force stop, save APK, uninstall), device info, go wireless, connect by IP, back/home/recents/power/volume, reboot
- MCP server: `multiscrcpy.exe --mcp` (the MCP button shows how to add it to Claude Code or another MCP app)

Screenshots and recordings go to `Pictures\multiscrcpy`. Settings: `%APPDATA%\multiscrcpy`.

## Build

`powershell -ExecutionPolicy Bypass -File build.ps1` uses the C# compiler that ships with Windows (so the sources are C# 5). No installs.
`Core.cs` = entry point + adb/scrcpy helpers, `Window.cs` = the window (a scrcpy window is started off-screen and placed inside a tile),
`Mcp.cs` = the MCP server. Commit the rebuilt `multiscrcpy.exe` with source changes: the site serves that file.
