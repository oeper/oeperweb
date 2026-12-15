using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace MultiScrcpy
{
    // Internet over USB (reverse tethering) with the user's own gnirehtet (Apache-2.0, never bundled):
    // one relay on this PC, and a small VPN app on each device that has it switched on.
    static class UsbNet
    {
        public static volatile string Exe;
        static readonly HashSet<string> wanted = new HashSet<string>();      // hardware ids the owner switched on
        static readonly Dictionary<string, DateTime> tried = new Dictionary<string, DateTime>();
        static readonly Dictionary<string, bool> running = new Dictionary<string, bool>();   // serial -> believed running
        static Process relay;
        static readonly object gate = new object();

        public static void Load(Dictionary<string, string> settings)
        {
            string text, saved;
            if (settings.TryGetValue("gnirehtet", out saved) && File.Exists(saved)) Exe = saved; else Exe = Find();
            if (settings.TryGetValue("usbnet", out text))
                foreach (var id in text.Split('|')) if (id.Length > 0) lock (gate) wanted.Add(id);
        }

        public static string Save() { lock (gate) return string.Join("|", new List<string>(wanted).ToArray()); }
        public static bool Has(string id) { lock (gate) return id != null && wanted.Contains(id); }

        static string Find()
        {
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            var roots = new List<string> { Path.GetDirectoryName(Application.ExecutablePath), Path.Combine(home, "Downloads"), home };
            foreach (var p in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) if (p.Trim().Length > 0) roots.Add(p.Trim().Trim('"'));
            foreach (var root in roots)
            {
                try
                {
                    var direct = Path.Combine(root, "gnirehtet.exe");
                    if (File.Exists(direct)) return direct;
                    foreach (var dir in Directory.GetDirectories(root, "*gnirehtet*"))
                    {
                        direct = Path.Combine(dir, "gnirehtet.exe");
                        if (File.Exists(direct)) return direct;
                        foreach (var inner in Directory.GetDirectories(dir, "*gnirehtet*"))
                        {
                            direct = Path.Combine(inner, "gnirehtet.exe");
                            if (File.Exists(direct)) return direct;
                        }
                    }
                }
                catch { }
            }
            return null;
        }

        static ProcessStartInfo Start(string args)
        {
            var info = Core.Hidden(Exe, args);
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            info.RedirectStandardInput = true;      // gnirehtet hands its stdio to adb; a GUI process has no valid stdin
            info.WorkingDirectory = Path.GetDirectoryName(Exe);
            info.EnvironmentVariables["ADB"] = Core.Adb;      // use the same adb as the rest of the app
            return info;
        }

        static string Run(string args, int ms)
        {
            using (var p = Process.Start(Start(args)))
            {
                var sb = new StringBuilder();
                p.OutputDataReceived += delegate (object s, DataReceivedEventArgs e) { if (e.Data != null) sb.AppendLine(e.Data); };
                p.ErrorDataReceived += delegate (object s, DataReceivedEventArgs e) { if (e.Data != null) sb.AppendLine(e.Data); };
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                try { p.StandardInput.Close(); } catch { }
                if (!p.WaitForExit(ms)) { try { p.Kill(); } catch { } }
                return sb.ToString();
            }
        }

        static string ErrorLine(string text)
        {
            foreach (var line in text.Split('\n')) if (line.IndexOf("ERROR", StringComparison.Ordinal) >= 0) return line.Trim();
            return text.Trim();
        }

        static void EnsureRelay()
        {
            lock (gate)
            {
                if (relay != null && !relay.HasExited) return;
                var info = Start("relay");
                relay = Process.Start(info);
                relay.OutputDataReceived += delegate { };      // drain so it never blocks
                relay.ErrorDataReceived += delegate { };
                relay.BeginOutputReadLine();
                relay.BeginErrorReadLine();
                relay.StandardInput.Close();
            }
        }

        public static string Enable(string serial, string id)
        {
            if (Exe == null) return "gnirehtet wasn't found. Download it (github.com/Genymobile/gnirehtet) and use \"Find gnirehtet...\".";
            lock (gate) wanted.Add(id);
            return Begin(serial);
        }

        static string Begin(string serial)
        {
            try
            {
                EnsureRelay();
                if (Core.Shell(serial, "pm list packages com.genymobile.gnirehtet", 8000).Out.IndexOf("com.genymobile.gnirehtet", StringComparison.Ordinal) < 0)
                {
                    var installed = Run("install " + Core.Quote(serial), 60000);
                    if (installed.IndexOf("ERROR", StringComparison.Ordinal) >= 0) { lock (gate) running[serial] = false; return "gnirehtet couldn't install its app: " + ErrorLine(installed); }
                }
                var text = Run("start " + Core.Quote(serial), 40000);
                lock (gate) running[serial] = true;
                if (text.IndexOf("Please accept", StringComparison.OrdinalIgnoreCase) >= 0 || text.IndexOf("consent", StringComparison.OrdinalIgnoreCase) >= 0)
                    return "On the device, accept the VPN request once, then it works by itself.";
                if (text.IndexOf("ERROR", StringComparison.Ordinal) >= 0 && text.IndexOf("Started", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    lock (gate) running[serial] = false;
                    return "gnirehtet: " + ErrorLine(text);
                }
                return null;
            }
            catch (Exception e) { return e.Message; }
        }

        public static string Disable(string serial, string id)
        {
            lock (gate) { wanted.Remove(id); running.Remove(serial); }
            string problem = null;
            try { if (Exe != null) Run("stop " + Core.Quote(serial), 15000); }
            catch (Exception e) { problem = e.Message; }
            StopRelayIfIdle();
            return problem;
        }

        static void StopRelayIfIdle()
        {
            lock (gate)
            {
                if (wanted.Count > 0 || relay == null) return;
                try { if (!relay.HasExited) relay.Kill(); } catch { }
                relay = null;
            }
        }

        // every round: switch it on again for devices that were plugged in again
        public static bool Keep(List<Device> all)
        {
            if (Exe == null) return false;
            var changed = false;
            lock (gate)
            {
                foreach (var serial in new List<string>(running.Keys))
                    if (!all.Exists(d => d.Serial == serial && d.State == "device")) running.Remove(serial);
            }
            foreach (var d in all)
            {
                if (d.State != "device" || !Has(d.Hw ?? d.Serial)) continue;
                bool up;
                lock (gate) up = running.TryGetValue(d.Serial, out up) && up;
                if (up) continue;
                DateTime last;
                if (tried.TryGetValue(d.Serial, out last) && (DateTime.Now - last).TotalSeconds < 30) continue;
                tried[d.Serial] = DateTime.Now;
                var serial = d.Serial;
                ThreadPool.QueueUserWorkItem(delegate { Begin(serial); });
                changed = true;
            }
            return changed;
        }

        public static void Shutdown(IEnumerable<string> serials)
        {
            // leaves the owner's choice saved but ends the relay with the app
            lock (gate)
            {
                try { if (relay != null && !relay.HasExited) relay.Kill(); } catch { }
                relay = null;
            }
        }
    }
}
