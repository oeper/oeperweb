// multiscrcpy: view and drive connected Android devices with scrcpy and adb. This file: entry point and everything both the window and the MCP server use.
// Build: build.ps1 (uses the C# compiler that ships with Windows, so the sources stick to C# 5).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("multiscrcpy")]
[assembly: AssemblyProduct("multiscrcpy")]
[assembly: AssemblyDescription("View and control connected Android devices with scrcpy and adb")]
[assembly: AssemblyCompany("oeper.dev")]
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

namespace MultiScrcpy
{
    class Device
    {
        public string Serial, State, Model, Name, Hw, Link;
    }

    class Known
    {
        public string Name, Hw;
    }

    class Result
    {
        public int Code;
        public string Out = "", Err = "";
        public byte[] Bytes;
        public string All { get { return (Out + (Err.Length > 0 ? "\n" + Err : "")).Trim(); } }
    }

    static class Core
    {
        public static volatile string Scrcpy;
        static readonly Dictionary<string, Known> devicesKnown = new Dictionary<string, Known>();
        static string serverFor;

        public static string SettingsDir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "multiscrcpy"); }
        }

        public static string CaptureDir
        {
            get
            {
                var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "multiscrcpy");
                Directory.CreateDirectory(dir);
                return dir;
            }
        }

        public static Dictionary<string, string> LoadSettings()
        {
            var result = new Dictionary<string, string>();
            try
            {
                foreach (var line in File.ReadAllLines(Path.Combine(SettingsDir, "settings.txt")))
                {
                    int eq = line.IndexOf('=');
                    if (eq > 0) result[line.Substring(0, eq)] = line.Substring(eq + 1);
                }
            }
            catch { }
            return result;
        }

        public static void SaveSettings(Dictionary<string, string> values)
        {
            try
            {
                Directory.CreateDirectory(SettingsDir);
                var lines = new List<string>();
                foreach (var pair in values) lines.Add(pair.Key + "=" + pair.Value);
                File.WriteAllLines(Path.Combine(SettingsDir, "settings.txt"), lines.ToArray());
            }
            catch { }
        }

        public static void LocateAtStart()
        {
            string saved;
            if (LoadSettings().TryGetValue("scrcpy", out saved) && File.Exists(saved)) Scrcpy = saved;
            else Scrcpy = FindScrcpy();
        }

        // ---------- finding scrcpy ----------

        static string FindScrcpy()
        {
            var found = new List<string>();
            var here = Path.GetDirectoryName(Application.ExecutablePath);
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            Check(found, here);
            foreach (var p in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) Check(found, p.Trim().Trim('"'));
            Check(found, Path.Combine(home, "scoop", "apps", "scrcpy", "current"));
            var roots = new[]
            {
                here, home, Path.Combine(home, "Downloads"), Environment.GetFolderPath(Environment.SpecialFolder.Desktop),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Path.Combine(local, "Programs"),
                Path.Combine(local, "Microsoft", "WinGet", "Packages"), Path.GetPathRoot(Environment.SystemDirectory)
            };
            foreach (var root in roots)
                foreach (var dir in Folders(root, "*scrcpy*"))
                {
                    Check(found, dir);
                    foreach (var inner in Folders(dir, "*scrcpy*")) Check(found, inner);
                }
            string best = null;
            Version bestVersion = null;
            foreach (var path in found)
            {
                var m = Regex.Match(path, @"v(\d+\.\d+(\.\d+)?)", RegexOptions.IgnoreCase);
                var v = m.Success ? new Version(m.Groups[1].Value) : new Version(0, 0);
                if (best == null || v > bestVersion) { best = path; bestVersion = v; }
            }
            return best;
        }

        static string[] Folders(string root, string pattern)
        {
            try { return string.IsNullOrEmpty(root) ? new string[0] : Directory.GetDirectories(root, pattern); }
            catch { return new string[0]; }
        }

        static void Check(List<string> found, string dir)
        {
            try
            {
                if (string.IsNullOrEmpty(dir)) return;
                var path = Path.Combine(dir, "scrcpy.exe");
                if (File.Exists(path)) found.Add(path);
            }
            catch { }
        }

        public static string Adb
        {
            get
            {
                var s = Scrcpy;
                if (s != null)
                {
                    var beside = Path.Combine(Path.GetDirectoryName(s), "adb.exe");
                    if (File.Exists(beside)) return beside;
                }
                return "adb.exe";
            }
        }

        // ---------- running programs ----------

        // quoting as Windows programs read their command line
        public static string Quote(string arg)
        {
            var sb = new StringBuilder("\"");
            int slashes = 0;
            foreach (var c in arg)
            {
                if (c == '\\') { slashes++; continue; }
                if (c == '"') sb.Append('\\', slashes * 2 + 1);
                else sb.Append('\\', slashes);
                slashes = 0;
                sb.Append(c);
            }
            sb.Append('\\', slashes * 2);
            return sb.Append('"').ToString();
        }

        // quoting for the shell on the device
        public static string ShellQuote(string arg)
        {
            return "'" + arg.Replace("'", "'\\''") + "'";
        }

        public static ProcessStartInfo Hidden(string file, string args)
        {
            return new ProcessStartInfo(file, args) { UseShellExecute = false, CreateNoWindow = true };
        }

        static void EnsureServer()
        {
            var adb = Adb;
            if (serverFor == adb) return;
            // started without a pipe, so the adb server that stays behind doesn't hold one open
            using (var p = Process.Start(Hidden(adb, "start-server"))) p.WaitForExit(15000);
            serverFor = adb;
        }

        public static Result Run(string args, int timeout, bool binary = false)
        {
            EnsureServer();
            var info = Hidden(Adb, args);
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            info.RedirectStandardInput = true;
            info.StandardOutputEncoding = Encoding.UTF8;
            info.StandardErrorEncoding = Encoding.UTF8;
            using (var p = Process.Start(info))
            {
                p.StandardInput.Close();
                var bytes = new MemoryStream();
                Task<string> text = null;
                Task copy;
                if (binary) copy = p.StandardOutput.BaseStream.CopyToAsync(bytes);
                else copy = text = p.StandardOutput.ReadToEndAsync();
                var errors = p.StandardError.ReadToEndAsync();
                if (!Task.WaitAll(new[] { copy, errors }, timeout) || !p.WaitForExit(timeout))
                {
                    try { p.Kill(); } catch { }
                    serverFor = null;
                    return new Result { Code = -1, Err = "adb did not answer in time" };
                }
                return new Result { Code = p.ExitCode, Out = binary ? "" : text.Result, Err = errors.Result, Bytes = binary ? bytes.ToArray() : null };
            }
        }

        public static Result OnDevice(string serial, string args, int timeout, bool binary = false)
        {
            return Run("-s " + Quote(serial) + " " + args, timeout, binary);
        }

        public static Result Shell(string serial, string command, int timeout)
        {
            return OnDevice(serial, "shell " + Quote(command), timeout);
        }

        // ---------- devices ----------

        public static List<Device> Devices()
        {
            var run = Run("devices -l", 6000);
            if (run.Code != 0) throw new Exception(run.All);
            var result = new List<Device>();
            foreach (var raw in run.Out.Split('\n'))
            {
                var line = raw.Trim();
                if (line.Length == 0 || line.StartsWith("List of") || line.StartsWith("*")) continue;
                var m = Regex.Match(line, @"^(\S+)\s+(device|unauthorized|offline|recovery|sideload|authorizing|connecting|no permissions)\b(.*)$");
                if (!m.Success) continue;
                var model = Regex.Match(m.Groups[3].Value, @"model:(\S+)");
                var d = new Device { Serial = m.Groups[1].Value, State = m.Groups[2].Value, Model = model.Success ? model.Groups[1].Value.Replace('_', ' ') : "" };
                if (d.State == "device") Learn(d);
                Known known;
                lock (devicesKnown) if (devicesKnown.TryGetValue(d.Serial, out known)) { d.Hw = known.Hw; d.Name = known.Name; }
                result.Add(d);
            }
            // an address that went away may come back as another device
            lock (devicesKnown)
                foreach (var serial in new List<string>(devicesKnown.Keys))
                    if (!result.Exists(d => d.Serial == serial)) devicesKnown.Remove(serial);
            return result;
        }

        // asked once per connection: the hardware serial (the same over USB and Wi-Fi) and the name the owner gave the device
        static void Learn(Device d)
        {
            lock (devicesKnown) if (devicesKnown.ContainsKey(d.Serial)) return;
            var run = Shell(d.Serial, "echo hw=$(getprop ro.serialno); settings get global device_name; getprop ro.product.marketname", 4000);
            if (run.Code != 0) return;
            var known = new Known();
            foreach (var raw in run.Out.Split('\n'))
            {
                var line = raw.Trim();
                if (line.StartsWith("hw=")) known.Hw = line.Length > 3 ? line.Substring(3) : null;
                else if (line.Length > 0 && line != "null" && known.Name == null) known.Name = line;
            }
            lock (devicesKnown) devicesKnown[d.Serial] = known;
        }

        // one entry per device, however many ways it is connected: the one in use, else USB, else the first
        public static List<Device> Merge(List<Device> all, Func<string, bool> inUse)
        {
            var result = new List<Device>();
            var groups = new Dictionary<string, List<Device>>();
            foreach (var d in all)
            {
                var key = d.Hw ?? d.Serial;
                if (!groups.ContainsKey(key)) groups[key] = new List<Device>();
                groups[key].Add(d);
            }
            foreach (var links in groups.Values)
            {
                var ready = links.FindAll(d => d.State == "device");
                var pick = ready.Find(d => inUse != null && inUse(d.Serial)) ?? ready.Find(d => Connection(d.Serial) == "USB") ?? (ready.Count > 0 ? ready[0] : links[0]);
                var kinds = new List<string>();
                foreach (var d in ready.Count > 0 ? ready : links)
                    if (!kinds.Contains(Connection(d.Serial))) kinds.Add(Connection(d.Serial));
                kinds.Sort();
                pick.Link = string.Join("+", kinds.ToArray());
                result.Add(pick);
            }
            return result;
        }

        public static string NameOf(Device d)
        {
            if (d.Name == null) return d.Model.Length > 0 ? d.Model : d.Serial;
            return d.Model.Length > 0 && !string.Equals(d.Name, d.Model, StringComparison.OrdinalIgnoreCase) ? d.Name + " (" + d.Model + ")" : d.Name;
        }

        public static string Connection(string serial)
        {
            if (serial.StartsWith("emulator-")) return "Emulator";
            return serial.IndexOf(':') >= 0 || serial.Contains("._adb") ? "Wi-Fi" : "USB";
        }

        // every scrcpy gets its own port: started together on the default one, their video streams can cross
        public static int FreePort()
        {
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            var port = ((IPEndPoint)listener.LocalEndpoint).Port;
            listener.Stop();
            return port;
        }

        public static byte[] Screenshot(string serial)
        {
            var run = OnDevice(serial, "exec-out screencap -p", 20000, true);
            var b = run.Bytes;
            // some devices print a warning before the picture: cut to where the PNG starts
            for (int i = 0; b != null && i + 4 < b.Length && i < 4096; i++)
                if (b[i] == 0x89 && b[i + 1] == 'P' && b[i + 2] == 'N' && b[i + 3] == 'G')
                {
                    var png = new byte[b.Length - i];
                    Array.Copy(b, i, png, 0, png.Length);
                    return png;
                }
            throw new Exception("Couldn't take a screenshot. " + run.Err.Trim());
        }

        public static string WifiAddress(string serial)
        {
            var m = Regex.Match(Shell(serial, "ip -f inet addr show wlan0", 8000).Out, @"inet (\d+\.\d+\.\d+\.\d+)");
            return m.Success ? m.Groups[1].Value : null;
        }

        public static string Info(string serial)
        {
            var run = Shell(serial, "getprop ro.product.manufacturer; getprop ro.product.model; getprop ro.build.version.release; getprop ro.build.version.sdk;"
                + " dumpsys battery | grep -m1 ' level:'; wm size | tail -n 1; df -h /data | tail -n 1", 15000);
            var lines = run.Out.Replace("\r", "").Split('\n');
            if (run.Code != 0 || lines.Length < 7) throw new Exception("Couldn't read the device. " + run.All);
            var disk = lines[6].Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            return "Device: " + lines[0] + " " + lines[1] + "\nAndroid: " + lines[2] + " (API " + lines[3] + ")\nBattery: " + lines[4].Replace("level:", "").Trim() + "%"
                + "\nScreen: " + lines[5].Substring(lines[5].IndexOf(':') + 1).Trim()
                + (disk.Length > 3 ? "\nStorage free: " + disk[3] + " of " + disk[1] : "")
                + "\nWi-Fi address: " + (WifiAddress(serial) ?? "none") + "\nSerial: " + serial;
        }

        public static string FileName(string name)
        {
            var clean = Regex.Replace(name, @"[^\w\- ]", "").Trim().Replace(' ', '-');
            return (clean.Length == 0 ? "device" : clean) + "-" + DateTime.Now.ToString("yyyyMMdd-HHmmss");
        }
    }

    // devices the owner made wireless: hardware serial -> address. Kept so they are reconnected, and switched on again after a restart.
    static class Wireless
    {
        static readonly Dictionary<string, string> known = new Dictionary<string, string>();
        static readonly Dictionary<string, DateTime> tried = new Dictionary<string, DateTime>();

        public static void Load(Dictionary<string, string> settings)
        {
            string text;
            if (!settings.TryGetValue("wireless", out text)) return;
            foreach (var pair in text.Split('|'))
            {
                int at = pair.IndexOf('>');
                if (at > 0) lock (known) known[pair.Substring(0, at)] = pair.Substring(at + 1);
            }
        }

        public static string Save()
        {
            var parts = new List<string>();
            lock (known) foreach (var pair in known) parts.Add(pair.Key + ">" + pair.Value);
            return string.Join("|", parts.ToArray());
        }

        public static bool Has(string hw)
        {
            lock (known) return hw != null && known.ContainsKey(hw);
        }

        public static void Forget(string hw)
        {
            lock (known) known.Remove(hw);
        }

        // switches adb on over the network (needs the current connection to be up) and connects to it
        public static string Enable(string serial, string hw)
        {
            var ip = Core.WifiAddress(serial);
            if (ip == null) return "The device isn't on Wi-Fi.";
            if (Core.Shell(serial, "getprop service.adb.tcp.port", 8000).Out.Trim() != "5555")
            {
                var switched = Core.OnDevice(serial, "tcpip 5555", 15000);
                if (switched.Code != 0) return switched.All;
                Thread.Sleep(2500);
            }
            var address = ip + ":5555";
            var run = Core.Run("connect " + Core.Quote(address), 12000);
            if (!run.All.Contains("connected to")) return "Couldn't connect to " + address + ". Are the PC and the device on the same network?";
            lock (known) known[hw ?? serial] = address;
            return null;
        }

        // called with the connected devices every round; busy = connections that are being viewed or recorded
        public static bool Keep(List<Device> all, string[] busy)
        {
            var changed = false;
            List<KeyValuePair<string, string>> pairs;
            lock (known) pairs = new List<KeyValuePair<string, string>>(known);
            foreach (var pair in pairs)
            {
                var links = all.FindAll(d => d.Hw == pair.Key);
                if (links.Exists(d => d.State == "device" && Core.Connection(d.Serial) == "Wi-Fi")) continue;
                DateTime last;
                if (tried.TryGetValue(pair.Key, out last) && (DateTime.Now - last).TotalSeconds < 30) continue;
                tried[pair.Key] = DateTime.Now;
                var usb = links.Find(d => d.State == "device" && Core.Connection(d.Serial) == "USB");
                if (usb != null)
                {
                    // plugged in but not reachable over Wi-Fi (it restarted, or its address changed)
                    if (Array.IndexOf(busy, usb.Serial) < 0) { Enable(usb.Serial, pair.Key); changed = true; }
                    continue;
                }
                var address = pair.Value;
                var stale = all.Exists(d => d.Serial == address && d.State == "offline");
                Task.Factory.StartNew(delegate
                {
                    try
                    {
                        if (stale) Core.Run("disconnect " + Core.Quote(address), 5000);
                        Core.Run("connect " + Core.Quote(address), 12000);
                    }
                    catch { }
                });
            }
            return changed;
        }
    }

    static class Native
    {
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
        [DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int which);
        [DllImport("kernel32.dll")] public static extern bool SetHandleInformation(IntPtr handle, int mask, int flags);
    }

    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            Core.LocateAtStart();
            Wireless.Load(Core.LoadSettings());
            UsbNet.Load(Core.LoadSettings());
            if (args.Length > 0 && args[0] == "--mcp")
            {
                // programs started from here must not inherit the pipes the MCP client talks over
                for (int i = -12; i <= -10; i++) Native.SetHandleInformation(Native.GetStdHandle(i), 1, 0);
                Mcp.Serve();
                return;
            }
            try { if (!Native.SetProcessDpiAwarenessContext(new IntPtr(-4))) Native.SetProcessDPIAware(); }
            catch { try { Native.SetProcessDPIAware(); } catch { } }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }
}
