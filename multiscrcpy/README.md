# multiscrcpy

View and control the Android devices connected to a Windows PC in one window, with [scrcpy](https://github.com/Genymobile/scrcpy) and adb.
Download: https://oeper.dev/multiscrcpy/multiscrcpy.exe (needs scrcpy: unzip it next to the exe, or in Downloads / Desktop, or press "Find scrcpy...").

- live device list (USB, Wi-Fi, emulators), one entry per device; several screens inside the window
- a layout like Android Studio's: drag any tab (screens, device list, terminal) beside, above, below or onto another, drag the gaps to resize,
  float it or give it its own window, double-click to maximize, right-click a screen to zoom. "Layout" arranges screens (side by side, stacked,
  grid, tabs), moves the toolbar and saves named layouts; it is remembered in %APPDATA%\multiscrcpy\layout.json
- "USB internet": gives the selected device this PC's internet through the cable (reverse tethering with your own gnirehtet, found next to the exe, in Downloads or on PATH, or pick it once). On/off per device, remembered and switched on again when the device is plugged in again; the status shows "Ready · net". The device asks once to accept the VPN. MCP tool `usb_internet`. The relay runs only while multiscrcpy runs.
- "Go wireless": no cable needed after that. multiscrcpy reconnects by itself; after a device restarts, plug it in once
- adb terminal per device, screenshot, record, install APK (or drop it on the window), send files
- app manager (open, force stop, save APK, uninstall), device info, go wireless, connect by IP, back/home/recents/power/volume, reboot
- MCP server: `multiscrcpy.exe --mcp` (the MCP button shows how to add it to Claude Code or another MCP app)

Screenshots and recordings go to `Pictures\multiscrcpy`. Settings: `%APPDATA%\multiscrcpy`.

## Build

`powershell -ExecutionPolicy Bypass -File build.ps1` uses the C# compiler that ships with Windows (so the sources are C# 5). No installs.
`Core.cs` = entry point + adb/scrcpy helpers, `Window.cs` = the window (a scrcpy window is started off-screen and placed inside a tile),
`Mcp.cs` = the MCP server. Commit the rebuilt `multiscrcpy.exe` with source changes: the site serves that file.
