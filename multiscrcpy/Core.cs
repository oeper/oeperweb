// multiscrcpy: view and drive connected Android devices with scrcpy and adb. This file: entry point and everything both the window and the MCP server use.
// Build: build.ps1 (uses the C# compiler that ships with Windows, so the sources stick to C# 5).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("multiscrcpy")]
[assembly: AssemblyProduct("multiscrcpy")]
[assembly: AssemblyDescription("View and control connected Android devices with scrcpy and adb")]
[assembly: AssemblyCompany("oeper.dev")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace MultiScrcpy
{
    class Device
    {
        public string Serial, State, Model;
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
        static readonly Dictionary<string, string> names = new Dictionary<string, string>();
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
                result.Add(new Device { Serial = m.Groups[1].Value, State = m.Groups[2].Value, Model = model.Success ? model.Groups[1].Value.Replace('_', ' ') : "" });
            }
            return result;
        }

        // the name the owner gave the device, else its shop name, asked once per device
        public static void LearnName(Device d)
        {
            lock (names) if (names.ContainsKey(d.Serial)) return;
            var run = Shell(d.Serial, "settings get global device_name; getprop ro.product.marketname", 4000);
            if (run.Code != 0) return;
            foreach (var raw in run.Out.Split('\n'))
            {
                var line = raw.Trim();
                if (line.Length == 0 || line == "null") continue;
                lock (names) names[d.Serial] = line;
                return;
            }
        }

        public static string NameOf(Device d)
        {
            string name;
            lock (names) names.TryGetValue(d.Serial, out name);
            if (name == null) return d.Model.Length > 0 ? d.Model : d.Serial;
            return d.Model.Length > 0 && !string.Equals(name, d.Model, StringComparison.OrdinalIgnoreCase) ? name + " (" + d.Model + ")" : name;
        }

        public static string Connection(string serial)
        {
            if (serial.StartsWith("emulator-")) return "Emulator";
            return serial.IndexOf(':') >= 0 || serial.Contains("._adb") ? "Wi-Fi" : "USB";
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
