// The window: device list, the scrcpy screens placed inside it, toolbar and adb terminal. Where they sit: Dock.cs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace MultiScrcpy
{
    static class Win32
    {
        public delegate bool EnumProc(IntPtr window, IntPtr param);
        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr param);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int count);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr child, IntPtr parent);
        [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window, uint what);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongW")] public static extern int SetWindowLong(IntPtr window, int index, int value);
        [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr window, int x, int y, int width, int height, bool repaint);
        [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
        [DllImport("user32.dll")] public static extern IntPtr SetFocus(IntPtr window);
        [DllImport("kernel32.dll")] public static extern bool AttachConsole(uint process);
        [DllImport("kernel32.dll")] public static extern bool FreeConsole();
        [DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
        [DllImport("kernel32.dll")] public static extern bool GenerateConsoleCtrlEvent(uint what, uint group);
        [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);

        public static IntPtr FindWindow(int processId, string title)
        {
            var found = IntPtr.Zero;
            EnumWindows(delegate(IntPtr window, IntPtr unused)
            {
                uint owner;
                GetWindowThreadProcessId(window, out owner);
                if (owner != processId || !IsWindowVisible(window)) return true;
                var text = new StringBuilder(300);
                GetWindowText(window, text, 300);
                if (text.ToString() != title) return true;
                found = window;
                return false;
            }, IntPtr.Zero);
            return found;
        }

        // Ctrl+C to a hidden console program, so it can finish its file before it quits
        public static void Interrupt(Process process)
        {
            if (!AttachConsole((uint)process.Id)) { try { process.Kill(); } catch { } return; }
            SetConsoleCtrlHandler(IntPtr.Zero, true);
            GenerateConsoleCtrlEvent(0, 0);
            if (!process.WaitForExit(8000)) { try { process.Kill(); } catch { } }
            FreeConsole();
            SetConsoleCtrlHandler(IntPtr.Zero, false);
        }
    }

    // where a scrcpy window sits; clicking into it moves the keyboard there
    class HostPanel : Panel
    {
        public IntPtr Child = IntPtr.Zero;
        public Action Clicked;

        protected override void WndProc(ref Message m)
        {
            base.WndProc(ref m);
            int what = (int)(m.WParam.ToInt64() & 0xFFFF);
            if (m.Msg == 0x210 && (what == 0x201 || what == 0x204 || what == 0x207) && Child != IntPtr.Zero)
            {
                Win32.SetFocus(Child);
                if (Clicked != null) Clicked();
            }
        }

        public void Fit()
        {
            if (Child == IntPtr.Zero || Width < 2 || Height < 2) return;
            Win32.Rect r;
            if (Win32.GetClientRect(Child, out r) && (r.Right != Width || r.Bottom != Height))
                Win32.MoveWindow(Child, 0, 0, Width, Height, true);
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            Fit();
        }
    }

    // one device's screen: the scrcpy window sits in Host; zoomed in, Host is bigger than the tile and scrolls
    class Tile : Panel
    {
        public readonly string Serial;
        public readonly HostPanel Host = new HostPanel();
        public string PaneId;
        public double Zoom = 1;          // 1 = fit, 0 = actual size
        public Size Video;
        public Process Process;
        public DateTime Started = DateTime.Now;
        public bool Stopped;
        public int Attempt;
        public readonly Queue<string> Log = new Queue<string>();

        public Tile(string serial, Action select)
        {
            Serial = serial;
            BackColor = Color.Black;
            Host.Dock = DockStyle.Fill;
            Host.Clicked = select;
            var waiting = new Label { Dock = DockStyle.Fill, Text = "Connecting...", ForeColor = Color.Gray, TextAlign = ContentAlignment.MiddleCenter };
            Host.Controls.Add(waiting);
            Controls.Add(Host);
        }

        public void SetZoom(double zoom)
        {
            Zoom = zoom;
            ApplyZoom();
        }

        void ApplyZoom()
        {
            if (Zoom == 1)
            {
                AutoScroll = false;
                Host.Dock = DockStyle.Fill;
                return;
            }
            Host.Dock = DockStyle.None;
            AutoScroll = true;
            var size = Zoom == 0 && !Video.IsEmpty ? Video : new Size((int)(Width * Math.Max(1, Zoom)), (int)(Height * Math.Max(1, Zoom)));
            Host.Bounds = new Rectangle(AutoScrollPosition.X + Math.Max(0, (Width - size.Width) / 2), AutoScrollPosition.Y + Math.Max(0, (Height - size.Height) / 2), size.Width, size.Height);
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            if (Zoom != 1) ApplyZoom();
        }

        // puts the scrcpy window inside this tile; false = not yet, try again
        public bool Adopt(IntPtr window)
        {
            if (Host.Width < 2 || Host.Height < 2) return false;
            Win32.SetParent(window, Host.Handle);
            if (Win32.GetAncestor(window, 1) != Host.Handle) return false;
            Win32.SetWindowLong(window, -16, 0x40000000 | 0x10000000 | 0x04000000);   // child, visible, clip siblings
            Host.Controls.Clear();
            Host.Child = window;
            Win32.MoveWindow(window, 0, 0, Host.Width, Host.Height, true);
            return true;
        }
    }

    class Terminal
    {
        public readonly TextBox Box = new TextBox();
        public readonly List<string> History = new List<string>();
        readonly string serial;
        readonly StringBuilder pending = new StringBuilder();
        Process shell, command;
        StreamWriter input;

        public Terminal(string serial)
        {
            this.serial = serial;
            Box.Multiline = true;
            Box.ReadOnly = true;
            Box.WordWrap = true;
            Box.ScrollBars = ScrollBars.Vertical;
            Box.Dock = DockStyle.Fill;
            Box.BorderStyle = BorderStyle.None;
            Box.BackColor = Color.FromArgb(24, 26, 30);
            Box.ForeColor = Color.FromArgb(214, 218, 224);
            Box.Font = new Font("Consolas", 9.5f);
            Box.MaxLength = 0;
        }

        public void Write(string text)
        {
            text = Regex.Replace(text, @"\x1B\[[0-9;?]*[A-Za-z]", "").Replace("\r", "").Replace("\n", "\r\n");
            lock (pending)
            {
                pending.Append(text);
                if (pending.Length > 200000) pending.Remove(0, pending.Length - 100000);
            }
        }

        // called by the window's timer, so fast output doesn't stall it
        public void Flush()
        {
            string text;
            lock (pending)
            {
                if (pending.Length == 0) return;
                text = pending.ToString();
                pending.Length = 0;
            }
            if (Box.TextLength + text.Length > 150000)
            {
                var all = Box.Text + text;
                Box.Text = all.Substring(Math.Max(0, all.Length - 90000));
                Box.SelectionStart = Box.TextLength;
                Box.ScrollToCaret();
            }
            else Box.AppendText(text);
        }

        public void Send(string line)
        {
            History.Add(line);
            Write("\n$ " + line + "\n");
            if (line == "clear") { lock (pending) pending.Length = 0; Box.Clear(); return; }
            try
            {
                if (line == "adb" || line.StartsWith("adb "))
                {
                    command = Start("-s " + Core.Quote(serial) + " " + line.Substring(3).Trim());
                    return;
                }
                if (shell == null || shell.HasExited)
                {
                    shell = Start("-s " + Core.Quote(serial) + " shell");
                    input = new StreamWriter(shell.StandardInput.BaseStream, new UTF8Encoding(false)) { NewLine = "\n", AutoFlush = true };
                }
                input.WriteLine(line);
            }
            catch (Exception e) { Write(e.Message + "\n"); }
        }

        Process Start(string args)
        {
            var info = Core.Hidden(Core.Adb, args);
            info.RedirectStandardInput = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            info.StandardOutputEncoding = Encoding.UTF8;
            info.StandardErrorEncoding = Encoding.UTF8;
            var p = Process.Start(info);
            Pump(p.StandardOutput);
            Pump(p.StandardError);
            return p;
        }

        void Pump(StreamReader reader)
        {
            new Thread(delegate()
            {
                var buffer = new char[4096];
                try
                {
                    int read;
                    while ((read = reader.Read(buffer, 0, buffer.Length)) > 0) Write(new string(buffer, 0, read));
                }
                catch { }
            }) { IsBackground = true }.Start();
        }

        public void Stop()
        {
            foreach (var p in new[] { command, shell })
                try { if (p != null && !p.HasExited) p.Kill(); } catch { }
            command = shell = null;
        }
    }

    class MainForm : Form
    {
        readonly ListView list = new ListView();
        readonly Label empty = new Label();
        readonly DockManager dock;
        readonly Label terminalTitle = new Label();
        readonly Panel terminalHolder = new Panel();
        readonly Label prompt = new Label();
        readonly TextBox commandBox = new TextBox();
        readonly ToolStrip tools = new ToolStrip();
        readonly StatusStrip statusStrip = new StatusStrip();
        readonly ToolStripStatusLabel status = new ToolStripStatusLabel();
        readonly Button view = new Button(), viewAll = new Button(), stop = new Button(), locate = new Button();
        readonly LinkLabel download = new LinkLabel();
        readonly CheckBox screenOff = new CheckBox(), awake = new CheckBox(), mute = new CheckBox(), autoView = new CheckBox();
        readonly HashSet<string> seen = new HashSet<string>();
        bool scanned;
        readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer();
        ToolStripButton record;

        readonly Dictionary<string, Tile> tiles = new Dictionary<string, Tile>();
        readonly Dictionary<string, Terminal> terminals = new Dictionary<string, Terminal>();
        readonly Dictionary<string, Process> recordings = new Dictionary<string, Process>();
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        List<Device> devices = new List<Device>();
        volatile bool closing;
        volatile string[] busy = new string[0];
        ToolStripButton wireless, usbNet;
        string lastProblem, shownTerminal;
        int historyAt;

        public MainForm()
        {
            SuspendLayout();
            Text = "multiscrcpy";
            Font = SystemFonts.MessageBoxFont;
            AutoScaleDimensions = new SizeF(96F, 96F);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(1180, 720);
            MinimumSize = new Size(820, 480);
            StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            BuildToolbar();
            dock = new DockManager(this);
            var devicesPanel = BuildSidebar();
            var terminalPanel = BuildTerminal();

            statusStrip.Items.Add(status);
            status.Spring = true;
            status.TextAlign = ContentAlignment.MiddleLeft;
            Controls.Add(dock.Area);
            Controls.Add(tools);
            Controls.Add(statusStrip);
            ResumeLayout(false);

            LoadOptions();
            dock.ToolbarMoved = PlaceToolbar;
            dock.NewWindow = TakeDrops;
            TakeDrops(this);
            PlaceToolbar();
            var listHandle = list.Handle;   // the selection has to work even while the device list is hidden
            dock.Add(new Pane { Id = "devices", Title = () => "Devices", Content = devicesPanel, Close = () => dock.Hide("devices") });
            dock.Add(new Pane { Id = "terminal", Title = () => "adb terminal", Content = terminalPanel, Close = () => dock.Hide("terminal") });

            tick.Interval = 100;
            tick.Tick += delegate { OnTick(); };

            Load += delegate
            {
                var w = dock.Layout.Main;
                var bounds = new Rectangle(w.X, w.Y, w.Width, w.Height);
                if (bounds.Width >= MinimumSize.Width && bounds.Height >= MinimumSize.Height && DockManager.Reachable(bounds)) Bounds = bounds;
                if (w.Full) WindowState = FormWindowState.Maximized;
            };
            Shown += delegate
            {
                dock.Refresh();
                FitColumns();
                Render(null);
                tick.Start();
                new Thread(Watch) { IsBackground = true }.Start();
            };
            FormClosing += delegate { Shutdown(); };
        }

        // APKs and files can be dropped on the main window and on any floating one
        void TakeDrops(Form window)
        {
            window.AllowDrop = true;
            window.DragEnter += delegate(object s, DragEventArgs e) { if (e.Data.GetDataPresent(DataFormats.FileDrop)) e.Effect = DragDropEffects.Copy; };
            window.DragDrop += delegate(object s, DragEventArgs e) { Send((string[])e.Data.GetData(DataFormats.FileDrop)); };
        }

        void PlaceToolbar()
        {
            var where = dock.Layout.Toolbar;
            bool side = where == "Left" || where == "Right";
            tools.LayoutStyle = side ? ToolStripLayoutStyle.VerticalStackWithOverflow : ToolStripLayoutStyle.Flow;
            if (!side) ((FlowLayoutSettings)tools.LayoutSettings).WrapContents = true;
            tools.Dock = where == "Left" ? DockStyle.Left : where == "Right" ? DockStyle.Right : where == "Bottom" ? DockStyle.Bottom : DockStyle.Top;
        }

        // ---------- building the window ----------

        void BuildToolbar()
        {
            tools.GripStyle = ToolStripGripStyle.Hidden;
            tools.Padding = new Padding(4);
            tools.LayoutStyle = ToolStripLayoutStyle.Flow;
            ((FlowLayoutSettings)tools.LayoutSettings).WrapContents = true;
            Key("Back", 4); Key("Home", 3); Key("Recents", 187); Key("Power", 26); Key("Vol -", 25); Key("Vol +", 24);
            tools.Items.Add(new ToolStripSeparator());
            Tool("Screenshot", TakeScreenshot);
            record = Tool("Record", ToggleRecord);
            Tool("Install APK", PickApk);
            Tool("Send file", PickFile);
            Tool("Apps", ShowApps);
            Tool("Captures", delegate { Process.Start("explorer.exe", Core.Quote(Core.CaptureDir)); });
            tools.Items.Add(new ToolStripSeparator());
            Tool("Info", ShowInfo);
            wireless = Tool("Go wireless", GoWireless);
            usbNet = Tool("USB internet", ToggleUsbNet);
            Tool("Connect IP", ConnectIp);
            Tool("Terminal", delegate { dock.Toggle("terminal"); });
            var layout = new ToolStripDropDownButton("Layout") { DisplayStyle = ToolStripItemDisplayStyle.Text };
            layout.DropDownItems.Add("...");
            layout.DropDownOpening += delegate { dock.FillMenu(layout.DropDownItems); };
            tools.Items.Add(layout);
            Tool("MCP", ShowMcp);
            tools.Items.Add(new ToolStripSeparator());
            Tool("Reboot...", Reboot);
        }

        ToolStripButton Tool(string text, Action click)
        {
            var b = new ToolStripButton(text) { DisplayStyle = ToolStripItemDisplayStyle.Text };
            b.Click += delegate { click(); };
            tools.Items.Add(b);
            return b;
        }

        void Key(string text, int code)
        {
            Tool(text, delegate
            {
                var d = Active();
                if (d != null) Background(delegate { Core.Shell(d.Serial, "input keyevent " + code, 8000); return null; });
            });
        }

        Control BuildSidebar()
        {
            list.Dock = DockStyle.Fill;
            list.View = View.Details;
            list.FullRowSelect = true;
            list.HideSelection = false;
            list.MultiSelect = true;
            list.BorderStyle = BorderStyle.None;
            list.Columns.Add("Device", 170);
            list.Columns.Add("Link", 74);
            list.Columns.Add("Status", 70);
            list.ItemActivate += delegate { ViewChosen(); };
            // clicking a viewed device brings its tab forward
            list.MouseClick += delegate
            {
                var d = Active();
                Tile tile;
                if (d != null && tiles.TryGetValue(d.Serial, out tile)) dock.Show(tile.PaneId);
            };
            list.SelectedIndexChanged += delegate { SelectionChanged(); };
            list.Resize += delegate { FitColumns(); };
            empty.Dock = DockStyle.Fill;
            empty.TextAlign = ContentAlignment.MiddleCenter;
            empty.ForeColor = SystemColors.GrayText;
            empty.Visible = false;

            var bottom = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = true, Padding = new Padding(6) };
            Button(bottom, view, "View", ViewChosen);
            Button(bottom, viewAll, "View all", delegate { foreach (var d in devices.ToArray()) Start(d.Serial); });
            Button(bottom, stop, "Stop", StopChosen);
            bottom.SetFlowBreak(stop, true);
            Option(bottom, screenOff, "Turn device screen off");
            Option(bottom, awake, "Keep it awake");
            Option(bottom, mute, "No sound");
            Option(bottom, autoView, "View devices when plugged in");
            Button(bottom, locate, "Find scrcpy...", Locate);
            download.Text = "Get scrcpy";
            download.AutoSize = true;
            download.Margin = new Padding(8, 9, 0, 0);
            download.LinkClicked += delegate { try { Process.Start("https://github.com/Genymobile/scrcpy/releases/latest"); } catch { } };
            bottom.Controls.Add(download);

            var panel = new Panel { Dock = DockStyle.Fill, BackColor = SystemColors.Window };
            panel.Controls.Add(list);
            panel.Controls.Add(empty);
            panel.Controls.Add(bottom);
            return panel;
        }

        static void Button(FlowLayoutPanel parent, Button b, string text, Action click)
        {
            b.Text = text;
            b.AutoSize = true;
            b.MinimumSize = new Size(74, 28);
            b.Margin = new Padding(0, 2, 6, 2);
            b.UseVisualStyleBackColor = true;
            b.Click += delegate { click(); };
            parent.Controls.Add(b);
        }

        static void Option(FlowLayoutPanel parent, CheckBox box, string text)
        {
            box.Text = text;
            box.AutoSize = true;
            parent.Controls.Add(box);
            parent.SetFlowBreak(box, true);
        }

        Control BuildTerminal()
        {
            var top = new Panel { Dock = DockStyle.Top, BackColor = SystemColors.Control, Height = 30, Padding = new Padding(6, 3, 3, 3) };
            var title = terminalTitle;
            title.Dock = DockStyle.Fill;
            title.TextAlign = ContentAlignment.MiddleLeft;
            title.AutoEllipsis = true;
            var clear = new Button { Dock = DockStyle.Right, Text = "Clear", Width = 58 };
            var interrupt = new Button { Dock = DockStyle.Right, Text = "Stop", Width = 58 };
            clear.Click += delegate { var t = CurrentTerminal(); if (t != null) t.Box.Clear(); };
            interrupt.Click += delegate { var t = CurrentTerminal(); if (t != null) { t.Stop(); t.Write("\n[stopped]\n"); } };
            top.Controls.Add(title);
            top.Controls.Add(interrupt);
            top.Controls.Add(clear);

            terminalHolder.Dock = DockStyle.Fill;
            terminalHolder.BackColor = Color.FromArgb(24, 26, 30);

            var line = new Panel { Dock = DockStyle.Bottom, Height = 28, Padding = new Padding(6, 3, 6, 3) };
            prompt.Dock = DockStyle.Left;
            prompt.Text = "$";
            prompt.Width = 16;
            prompt.TextAlign = ContentAlignment.MiddleLeft;
            commandBox.Dock = DockStyle.Fill;
            commandBox.Font = new Font("Consolas", 9.5f);
            commandBox.Enabled = false;
            commandBox.KeyDown += CommandKey;
            line.Controls.Add(commandBox);
            line.Controls.Add(prompt);

            var panel = new Panel { Dock = DockStyle.Fill, BackColor = SystemColors.Control };
            panel.Controls.Add(terminalHolder);
            panel.Controls.Add(line);
            panel.Controls.Add(top);
            return panel;
        }

        void CommandKey(object sender, KeyEventArgs e)
        {
            var t = CurrentTerminal();
            if (t == null) return;
            if (e.KeyCode == Keys.Enter)
            {
                e.SuppressKeyPress = true;
                var text = commandBox.Text.Trim();
                commandBox.Clear();
                if (text.Length > 0) t.Send(text);
                historyAt = t.History.Count;
            }
            else if (e.KeyCode == Keys.Up || e.KeyCode == Keys.Down)
            {
                e.SuppressKeyPress = true;
                historyAt = Math.Max(0, Math.Min(t.History.Count, historyAt + (e.KeyCode == Keys.Up ? -1 : 1)));
                commandBox.Text = historyAt < t.History.Count ? t.History[historyAt] : "";
                commandBox.SelectionStart = commandBox.TextLength;
            }
        }

        void FitColumns()
        {
            if (list.Columns.Count < 3) return;
            list.Columns[1].Width = LogicalToDeviceUnits(74);
            list.Columns[2].Width = LogicalToDeviceUnits(70);
            list.Columns[0].Width = Math.Max(80, list.ClientSize.Width - list.Columns[1].Width - list.Columns[2].Width - 2);
        }

        // ---------- watching devices ----------

        void Watch()
        {
            while (!closing)
            {
                List<Device> now = new List<Device>();
                string problem = null;
                try
                {
                    now = Core.Devices();
                    // switching a device to Wi-Fi restarts its connection: list again before showing anything
                    if (Wireless.Keep(now, busy)) { wake.WaitOne(500); continue; }
                    UsbNet.Keep(now);
                }
                catch (System.ComponentModel.Win32Exception) { problem = "scrcpy wasn't found.\nPress \"Find scrcpy...\", or \"Get scrcpy\" to download it."; }
                catch (Exception e) { problem = e.Message; }
                if (closing) break;
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        devices = Core.Merge(now, s => tiles.ContainsKey(s) || recordings.ContainsKey(s));
                        Render(problem);
                        if (problem == null) ViewNew();
                    });
                }
                catch (InvalidOperationException) { break; }
                wake.WaitOne(1500);
            }
        }

        // starts viewing devices that have just appeared (not the ones already there when the app opened)
        void ViewNew()
        {
            seen.IntersectWith(devices.ConvertAll(d => d.Hw ?? d.Serial));
            foreach (var d in devices.FindAll(x => x.State == "device"))
                if (seen.Add(d.Hw ?? d.Serial) && scanned && autoView.Checked) Start(d.Serial);
            scanned = true;
        }

        static void Set(ListViewItem item, int column, string text)
        {
            if (item.SubItems[column].Text != text) item.SubItems[column].Text = text;
        }

        void Render(string problem)
        {
            lastProblem = problem;
            list.BeginUpdate();
            for (int i = list.Items.Count - 1; i >= 0; i--)
                if (!devices.Exists(d => d.Serial == (string)list.Items[i].Tag)) list.Items.RemoveAt(i);
            foreach (var d in devices)
            {
                ListViewItem item = null;
                foreach (ListViewItem x in list.Items) if ((string)x.Tag == d.Serial) item = x;
                if (item == null)
                {
                    item = new ListViewItem(new[] { "", "", "" }) { Tag = d.Serial };
                    list.Items.Add(item);
                }
                Set(item, 0, Core.NameOf(d));
                Set(item, 1, d.Link);
                Set(item, 2, recordings.ContainsKey(d.Serial) ? "Recording" : tiles.ContainsKey(d.Serial) ? "Viewing"
                    : d.State == "device" ? (UsbNet.Has(d.Hw ?? d.Serial) ? "Ready · net" : "Ready") : d.State == "unauthorized" ? "Allow on device" : d.State);
                item.ToolTipText = d.Link + "  " + d.Serial;
            }
            list.ShowItemToolTips = true;
            list.EndUpdate();
            if (list.SelectedItems.Count == 0 && list.Items.Count > 0) list.Items[0].Selected = true;

            empty.Text = problem ?? "No devices yet.\nPlug one in with USB\ndebugging turned on.";
            empty.Visible = devices.Count == 0;
            list.Visible = devices.Count > 0;
            download.Visible = Core.Scrcpy == null;
            SelectionChanged();
        }

        Device Active()
        {
            var serial = list.SelectedItems.Count > 0 ? (string)list.SelectedItems[0].Tag : null;
            if (list.FocusedItem != null && list.FocusedItem.Selected) serial = (string)list.FocusedItem.Tag;
            var d = devices.Find(x => x.Serial == serial);
            return d != null && d.State == "device" ? d : null;
        }

        void Select(string serial)
        {
            foreach (ListViewItem x in list.Items)
            {
                x.Selected = (string)x.Tag == serial;
                if (x.Selected) x.Focused = true;
            }
            SelectionChanged();
        }

        bool Ready(string serial)
        {
            return !tiles.ContainsKey(serial) && devices.Exists(d => d.Serial == serial && d.State == "device");
        }

        void SelectionChanged()
        {
            var inUse = new List<string>(tiles.Keys);
            inUse.AddRange(recordings.Keys);
            busy = inUse.ToArray();
            var d = Active();
            view.Enabled = Core.Scrcpy != null && devices.Exists(x => Ready(x.Serial));
            viewAll.Enabled = view.Enabled;
            stop.Enabled = tiles.Count > 0;
            foreach (ToolStripItem item in tools.Items)
                if (item.Text != "Captures" && item.Text != "Connect IP" && item.Text != "Terminal" && item.Text != "Layout" && item.Text != "MCP") item.Enabled = d != null;
            record.Text = d != null && recordings.ContainsKey(d.Serial) ? "■ Stop recording" : "Record";
            wireless.Text = d != null && Wireless.Has(d.Hw ?? d.Serial) ? "Stop wireless" : "Go wireless";
            usbNet.Text = d != null && UsbNet.Has(d.Hw ?? d.Serial) ? "USB internet: on" : "USB internet: off";
            Tile shownTile;
            dock.Focused = d != null && tiles.TryGetValue(d.Serial, out shownTile) ? shownTile.PaneId : null;
            dock.Invalidate();
            terminalTitle.Text = d != null ? Core.NameOf(d) : "No device";
            ShowTerminal(d);
        }

        Terminal CurrentTerminal()
        {
            Terminal t;
            return shownTerminal != null && terminals.TryGetValue(shownTerminal, out t) ? t : null;
        }

        void ShowTerminal(Device d)
        {
            var serial = d == null ? null : d.Serial;
            commandBox.Enabled = serial != null;
            if (serial == null || serial == shownTerminal) return;
            var t = TerminalFor(serial);
            shownTerminal = serial;
            terminalHolder.Controls.Clear();
            terminalHolder.Controls.Add(t.Box);
            historyAt = t.History.Count;
        }

        Terminal TerminalFor(string serial)
        {
            Terminal t;
            if (terminals.TryGetValue(serial, out t)) return t;
            t = terminals[serial] = new Terminal(serial);
            var d = devices.Find(x => x.Serial == serial);
            t.Write((d == null ? serial : Core.NameOf(d)) + "\nType a shell command, or one starting with \"adb\" (adb logcat -d, adb pull /sdcard/x .).\n");
            return t;
        }

        // ---------- the screens ----------

        void ViewChosen()
        {
            var chosen = new List<string>();
            foreach (ListViewItem x in list.SelectedItems) chosen.Add((string)x.Tag);
            foreach (var serial in chosen) Start(serial);
        }

        // scrcpy can crash (divide by zero) when its window is moved into ours: try again, then give it a window of its own
        const int CrashCode = unchecked((int)0xC0000094);
        const int OwnWindow = 2;

        void Start(string serial, int attempt = 0)
        {
            if (Core.Scrcpy == null || !Ready(serial)) return;
            var device = devices.Find(d => d.Serial == serial);
            var args = new StringBuilder("-s " + Core.Quote(serial) + " --port=" + Core.FreePort() + " --window-title "
                + Core.Quote(attempt == OwnWindow ? Core.NameOf(device) : "multiscrcpy:" + serial));
            if (attempt != OwnWindow) args.Append(" --window-borderless --window-x=-32000 --window-y=-32000");
            if (screenOff.Checked) args.Append(" --turn-screen-off");
            if (awake.Checked) args.Append(" --stay-awake");
            if (mute.Checked) args.Append(" --no-audio");

            var tile = new Tile(serial, delegate { Select(serial); });
            var info = Core.Hidden(Core.Scrcpy, args.ToString());
            info.WorkingDirectory = Path.GetDirectoryName(Core.Scrcpy);
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            var process = new Process { StartInfo = info, EnableRaisingEvents = true };
            DataReceivedEventHandler log = delegate(object s, DataReceivedEventArgs e)
            {
                if (e.Data == null) return;
                var video = Regex.Match(e.Data, @"Texture.*?(\d+)x(\d+)");
                if (video.Success) tile.Video = new Size(int.Parse(video.Groups[1].Value), int.Parse(video.Groups[2].Value));
                lock (tile.Log)
                {
                    tile.Log.Enqueue(e.Data);
                    while (tile.Log.Count > 12) tile.Log.Dequeue();
                }
            };
            process.OutputDataReceived += log;
            process.ErrorDataReceived += log;
            process.Exited += delegate
            {
                try { BeginInvoke((Action)delegate { Ended(tile); }); }
                catch (InvalidOperationException) { }
            };
            tile.Process = process;
            tile.Attempt = attempt;
            if (attempt == OwnWindow) tile.Host.Controls[0].Text = "This screen is open in its own window.";
            try
            {
                process.Start();
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
            }
            catch (Exception e)
            {
                Warn("Couldn't start scrcpy:\n" + e.Message);
                return;
            }
            tiles[serial] = tile;
            // the pane is named after the device, not the connection, so it comes back to the same place
            tile.PaneId = "screen:" + (device.Hw ?? serial);
            if (dock.Panes.ContainsKey(tile.PaneId)) tile.PaneId = "screen:" + serial;
            var name = Core.NameOf(device);
            dock.Add(new Pane
            {
                Id = tile.PaneId, Content = tile,
                Title = () => (recordings.ContainsKey(serial) ? "● " : "") + name,
                Close = () => Stop(serial),
                Selected = () => Select(serial),
                Menu = items => ZoomMenu(items, tile),
                Shape = () => tile.Video
            });
            Render(lastProblem);
        }

        void ZoomMenu(ToolStripItemCollection items, Tile tile)
        {
            var zoom = new ToolStripMenuItem("Zoom");
            Action<string, double, bool> add = delegate(string text, double value, bool on)
            {
                var item = new ToolStripMenuItem(text) { Checked = on };
                item.Click += delegate { tile.SetZoom(value); };
                zoom.DropDownItems.Add(item);
            };
            double now = Math.Max(1, tile.Zoom);
            add("Fit", 1, tile.Zoom == 1);
            add("Actual size", 0, tile.Zoom == 0);
            add("Zoom in", Math.Min(4, now * 1.25), false);
            add("Zoom out", now / 1.25 <= 1.01 ? 1 : now / 1.25, false);
            items.Add(zoom);
        }

        // picks up each new scrcpy window, keeps them sized (scrcpy resizes itself when a device rotates) and prints terminal output
        void OnTick()
        {
            foreach (var tile in tiles.Values)
            {
                if (tile.Host.Child != IntPtr.Zero) { tile.Host.Fit(); continue; }
                if (tile.Attempt == OwnWindow) continue;
                try
                {
                    if (tile.Process.HasExited) continue;
                    var window = Win32.FindWindow(tile.Process.Id, "multiscrcpy:" + tile.Serial);
                    if (window != IntPtr.Zero) tile.Adopt(window);
                }
                catch (InvalidOperationException) { }
            }
            var t = CurrentTerminal();
            if (t != null) t.Flush();
        }

        void Ended(Tile tile)
        {
            Tile current;
            if (!tiles.TryGetValue(tile.Serial, out current) || current != tile) return;
            tiles.Remove(tile.Serial);
            int code = 0;
            try { code = tile.Process.ExitCode; } catch { }
            tile.Host.Child = IntPtr.Zero;
            dock.Remove(tile.PaneId);
            tile.Dispose();
            Render(lastProblem);
            if (code == CrashCode && !tile.Stopped && tile.Attempt < OwnWindow)
            {
                Start(tile.Serial, tile.Attempt + 1);
                return;
            }
            // 2 = the device was unplugged while viewing, which needs no message
            bool unplugged = code == 2 && (DateTime.Now - tile.Started).TotalSeconds > 5;
            if (code != 0 && !tile.Stopped && !unplugged)
            {
                string text;
                lock (tile.Log) text = string.Join("\n", tile.Log.ToArray());
                Warn("scrcpy stopped (code " + code + ").\n\n" + text);
            }
        }

        void Stop(string serial)
        {
            Tile tile;
            if (!tiles.TryGetValue(serial, out tile)) return;
            tile.Stopped = true;
            try { tile.Process.Kill(); } catch { }
        }

        void StopChosen()
        {
            var chosen = new List<string>();
            foreach (ListViewItem x in list.SelectedItems)
                if (tiles.ContainsKey((string)x.Tag)) chosen.Add((string)x.Tag);
            if (chosen.Count == 0) chosen.AddRange(tiles.Keys);
            foreach (var serial in chosen) Stop(serial);
        }

        // ---------- tools ----------

        void Warn(string text)
        {
            MessageBox.Show(this, text, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }

        // runs adb work off the window's thread; the returned text goes to the status bar
        void Background(Func<string> work, Action after = null)
        {
            Task.Factory.StartNew(delegate
            {
                string message;
                try { message = work(); }
                catch (Exception e) { message = e.Message; }
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        if (message != null) status.Text = message.Replace('\n', ' ').Replace("\r", "");
                        if (after != null) after();
                    });
                }
                catch (InvalidOperationException) { }
            });
        }

        void TakeScreenshot()
        {
            var d = Active();
            if (d == null) return;
            var path = Path.Combine(Core.CaptureDir, Core.FileName(Core.NameOf(d)) + ".png");
            status.Text = "Taking a screenshot...";
            byte[] png = null;
            Background(delegate
            {
                png = Core.Screenshot(d.Serial);
                File.WriteAllBytes(path, png);
                return "Screenshot saved and copied: " + path;
            }, delegate
            {
                if (png == null) return;
                try { using (var image = Image.FromStream(new MemoryStream(png))) Clipboard.SetImage(image); } catch { }
            });
        }

        void ToggleRecord()
        {
            var d = Active();
            if (d == null || Core.Scrcpy == null) return;
            Process running;
            if (recordings.TryGetValue(d.Serial, out running))
            {
                status.Text = "Finishing the recording...";
                Win32.Interrupt(running);
                return;
            }
            var path = Path.Combine(Core.CaptureDir, Core.FileName(Core.NameOf(d)) + ".mp4");
            var info = Core.Hidden(Core.Scrcpy, "-s " + Core.Quote(d.Serial) + " --no-window --no-playback --no-control --port=" + Core.FreePort() + " --record=" + Core.Quote(path));
            info.WorkingDirectory = Path.GetDirectoryName(Core.Scrcpy);
            var process = new Process { StartInfo = info, EnableRaisingEvents = true };
            process.Exited += delegate
            {
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        recordings.Remove(d.Serial);
                        status.Text = File.Exists(path) && new FileInfo(path).Length > 0 ? "Recording saved: " + path : "The recording failed.";
                        Render(lastProblem);
                    });
                }
                catch (InvalidOperationException) { }
            };
            try { process.Start(); }
            catch (Exception e) { Warn(e.Message); return; }
            recordings[d.Serial] = process;
            status.Text = "Recording " + Core.NameOf(d) + "...";
            Render(lastProblem);
        }

        void PickApk()
        {
            using (var dialog = new OpenFileDialog { Title = "Install APK", Filter = "Android apps (*.apk)|*.apk", Multiselect = true })
                if (dialog.ShowDialog(this) == DialogResult.OK) Send(dialog.FileNames);
        }

        void PickFile()
        {
            using (var dialog = new OpenFileDialog { Title = "Send to the device's Download folder", Multiselect = true })
                if (dialog.ShowDialog(this) == DialogResult.OK) Send(dialog.FileNames, false);
        }

        // APKs are installed, anything else is copied to Download
        void Send(string[] files, bool install = true)
        {
            var d = Active();
            if (d == null || files == null) { status.Text = "Pick a connected device first."; return; }
            var terminal = TerminalFor(d.Serial);
            foreach (var each in files)
            {
                var file = each;
                bool apk = install && file.EndsWith(".apk", StringComparison.OrdinalIgnoreCase);
                var label = (apk ? "Installing " : "Copying ") + Path.GetFileName(file);
                status.Text = label + "...";
                terminal.Write("\n" + label + "\n");
                Background(delegate
                {
                    var run = Core.OnDevice(d.Serial, (apk ? "install -r " + Core.Quote(file) : "push " + Core.Quote(file) + " /sdcard/Download/"), 600000);
                    terminal.Write(run.All + "\n");
                    return run.Code == 0 ? (apk ? "Installed " : "Copied to Download: ") + Path.GetFileName(file) : "Failed: " + run.All;
                });
            }
        }

        void Reboot()
        {
            var d = Active();
            if (d == null) return;
            if (MessageBox.Show(this, "Reboot " + Core.NameOf(d) + "?", Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
            Background(delegate { Core.OnDevice(d.Serial, "reboot", 15000); return "Rebooting " + Core.NameOf(d); });
        }

        void ShowInfo()
        {
            var d = Active();
            if (d == null) return;
            var terminal = TerminalFor(d.Serial);
            dock.Show("terminal");
            Background(delegate { terminal.Write("\n" + Core.Info(d.Serial) + "\n"); return null; });
        }

        void ToggleUsbNet()
        {
            var d = Active();
            if (d == null) return;
            var id = d.Hw ?? d.Serial;
            if (UsbNet.Has(id))
            {
                status.Text = "Turning USB internet off...";
                Background(delegate { var problem = UsbNet.Disable(d.Serial, id); return problem ?? "USB internet is off for " + Core.NameOf(d) + "."; }, SaveOptions);
                return;
            }
            if (UsbNet.Exe == null)
            {
                using (var open = new OpenFileDialog { Title = "Find gnirehtet.exe", Filter = "gnirehtet.exe|gnirehtet.exe" })
                {
                    if (open.ShowDialog(this) != DialogResult.OK) { status.Text = "USB internet needs gnirehtet (github.com/Genymobile/gnirehtet). Download it, then press this again."; return; }
                    UsbNet.Exe = open.FileName;
                }
            }
            status.Text = "Turning USB internet on...";
            var name = Core.NameOf(d);
            Background(delegate
            {
                var problem = UsbNet.Enable(d.Serial, id);
                wake.Set();
                return problem ?? name + " now uses this PC's internet through the cable.";
            }, SaveOptions);
        }

        void GoWireless()
        {
            var d = Active();
            if (d == null) return;
            var id = d.Hw ?? d.Serial;
            if (Wireless.Has(id))
            {
                Wireless.Forget(id);
                SaveOptions();
                status.Text = "Turning wireless off...";
                // "usb" closes the network port on the device
                Background(delegate { Core.OnDevice(d.Serial, "usb", 15000); wake.Set(); return "Wireless is off for " + Core.NameOf(d) + "."; });
                return;
            }
            if (MessageBox.Show(this, "Let " + Core.NameOf(d) + " be reached over Wi-Fi?\n\nadb then listens on your network (port 5555). Only computers the device has approved can connect."
                    + " multiscrcpy reconnects to it by itself; after the device restarts, plug it in once. Do this on networks you trust.",
                    Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
            status.Text = "Switching to Wi-Fi...";
            var name = Core.NameOf(d);
            Background(delegate
            {
                var problem = Wireless.Enable(d.Serial, id);
                wake.Set();
                return problem ?? name + " is wireless now. You can unplug the cable.";
            }, SaveOptions);
        }

        void ShowApps()
        {
            var d = Active();
            if (d == null) return;
            using (var dialog = new Form { Text = "Apps on " + Core.NameOf(d), Icon = Icon, StartPosition = FormStartPosition.CenterParent, MinimizeBox = false, ShowInTaskbar = false, Font = Font })
            {
                dialog.ClientSize = new Size(LogicalToDeviceUnits(520), LogicalToDeviceUnits(460));
                var filter = new TextBox { Dock = DockStyle.Top };
                var apps = new ListBox { Dock = DockStyle.Fill, IntegralHeight = false };
                var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true, Padding = new Padding(4) };
                var note = new Label { Dock = DockStyle.Bottom, Height = LogicalToDeviceUnits(22), TextAlign = ContentAlignment.MiddleLeft, Text = "Loading...", AutoEllipsis = true };
                var system = new CheckBox { Text = "Show system apps", AutoSize = true, Margin = new Padding(12, 7, 0, 0) };
                var all = new List<string>();

                Action show = delegate
                {
                    apps.BeginUpdate();
                    apps.Items.Clear();
                    foreach (var name in all)
                        if (name.IndexOf(filter.Text.Trim(), StringComparison.OrdinalIgnoreCase) >= 0) apps.Items.Add(name);
                    apps.EndUpdate();
                };
                // runs adb work and shows the answer in this dialog, if it is still open
                Action<Func<string>, Action> run = delegate(Func<string> work, Action after)
                {
                    string message = null;
                    note.Text = "Working...";
                    Background(delegate { try { message = work(); } catch (Exception e) { message = e.Message; } return null; },
                        delegate { if (dialog.IsDisposed) return; note.Text = (message ?? "").Replace("\r", "").Replace("\n", " "); if (after != null) after(); });
                };
                Action load = delegate
                {
                    bool withSystem = system.Checked;
                    var found = new List<string>();
                    run(delegate
                    {
                        var result = Core.Shell(d.Serial, "pm list packages" + (withSystem ? "" : " -3"), 30000);
                        foreach (var line in result.Out.Replace("\r", "").Split('\n'))
                            if (line.StartsWith("package:")) found.Add(line.Substring(8));
                        found.Sort();
                        return found.Count + " apps";
                    }, delegate { all.Clear(); all.AddRange(found); show(); });
                };
                Action<string, Action<string>> button = delegate(string text, Action<string> act)
                {
                    var b = new Button { Text = text, AutoSize = true, MinimumSize = new Size(LogicalToDeviceUnits(84), LogicalToDeviceUnits(28)) };
                    b.Click += delegate
                    {
                        var package = apps.SelectedItem as string;
                        if (package != null && Regex.IsMatch(package, @"^[\w.]+$")) act(package);
                    };
                    buttons.Controls.Add(b);
                };

                button("Open", p => run(delegate { Core.Shell(d.Serial, "monkey -p " + p + " -c android.intent.category.LAUNCHER 1", 20000); return "Opened " + p; }, null));
                button("Force stop", p => run(delegate { Core.Shell(d.Serial, "am force-stop " + p, 15000); return "Stopped " + p; }, null));
                button("Save APK", p => run(delegate
                {
                    var paths = Core.Shell(d.Serial, "pm path " + p, 15000).Out.Replace("\r", "").Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries);
                    var folder = Path.Combine(Core.CaptureDir, Core.FileName(p));
                    Directory.CreateDirectory(folder);
                    foreach (var line in paths)
                    {
                        var result = Core.OnDevice(d.Serial, "pull " + Core.Quote(line.Substring(line.IndexOf(':') + 1)) + " " + Core.Quote(folder), 600000);
                        if (result.Code != 0) return result.All;
                    }
                    return "Saved to " + folder;
                }, null));
                button("Uninstall", p =>
                {
                    if (MessageBox.Show(dialog, "Uninstall " + p + "?\nIts data on the device is deleted too.", Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
                    run(delegate { return p + ": " + Core.OnDevice(d.Serial, "uninstall " + p, 60000).All; }, null);
                });
                buttons.Controls.Add(system);

                filter.TextChanged += delegate { show(); };
                system.CheckedChanged += delegate { load(); };
                dialog.Controls.Add(apps);
                dialog.Controls.Add(filter);
                dialog.Controls.Add(note);
                dialog.Controls.Add(buttons);
                dialog.Shown += delegate { load(); filter.Focus(); };
                dialog.ShowDialog(this);
            }
        }

        void ConnectIp()
        {
            using (var dialog = new Form { Text = "Connect over Wi-Fi", Icon = Icon, FormBorderStyle = FormBorderStyle.FixedDialog, StartPosition = FormStartPosition.CenterParent, MinimizeBox = false, MaximizeBox = false, Font = Font })
            {
                dialog.ClientSize = new Size(LogicalToDeviceUnits(360), LogicalToDeviceUnits(110));
                var label = new Label { Text = "Address shown under Wireless debugging (ip:port):", AutoSize = true, Location = new Point(LogicalToDeviceUnits(12), LogicalToDeviceUnits(12)) };
                var box = new TextBox { Location = new Point(LogicalToDeviceUnits(12), LogicalToDeviceUnits(40)), Width = LogicalToDeviceUnits(336) };
                var ok = new Button { Text = "Connect", DialogResult = DialogResult.OK, Location = new Point(LogicalToDeviceUnits(258), LogicalToDeviceUnits(74)), Size = new Size(LogicalToDeviceUnits(90), LogicalToDeviceUnits(28)) };
                dialog.Controls.AddRange(new Control[] { label, box, ok });
                dialog.AcceptButton = ok;
                if (dialog.ShowDialog(this) != DialogResult.OK || box.Text.Trim().Length == 0) return;
                var address = box.Text.Trim();
                status.Text = "Connecting...";
                Background(delegate { var run = Core.Run("connect " + Core.Quote(address), 20000); wake.Set(); return run.All; });
            }
        }

        void ShowMcp()
        {
            var exe = Application.ExecutablePath;
            var text = "multiscrcpy is also an MCP server: an AI app on this PC can then see and control your connected devices\r\n"
                + "(screenshots, taps, typing, shell, installing apps). Only add it to an app you trust with them.\r\n\r\n"
                + "Claude Code:\r\n\r\nclaude mcp add multiscrcpy -- \"" + exe + "\" --mcp\r\n\r\n"
                + "Other MCP apps (their config file):\r\n\r\n{\r\n  \"mcpServers\": {\r\n    \"multiscrcpy\": {\r\n      \"command\": \""
                + exe.Replace("\\", "\\\\") + "\",\r\n      \"args\": [\"--mcp\"]\r\n    }\r\n  }\r\n}\r\n";
            using (var dialog = new Form { Text = "MCP", Icon = Icon, StartPosition = FormStartPosition.CenterParent, MinimizeBox = false, MaximizeBox = false, Font = Font })
            {
                dialog.ClientSize = new Size(LogicalToDeviceUnits(640), LogicalToDeviceUnits(340));
                var box = new TextBox { Multiline = true, ReadOnly = true, Dock = DockStyle.Fill, ScrollBars = ScrollBars.Both, WordWrap = false, Font = new Font("Consolas", 9.5f), Text = text };
                dialog.Controls.Add(box);
                box.Select(0, 0);
                dialog.ShowDialog(this);
            }
        }

        void Locate()
        {
            using (var d = new OpenFileDialog { Title = "Where is scrcpy.exe?", Filter = "scrcpy.exe|scrcpy.exe" })
            {
                if (d.ShowDialog(this) != DialogResult.OK) return;
                Core.Scrcpy = d.FileName;
                SaveOptions();
                Render(lastProblem);
                wake.Set();
            }
        }

        // ---------- settings and closing ----------

        void LoadOptions()
        {
            var s = Core.LoadSettings();
            string v;
            screenOff.Checked = s.TryGetValue("screenOff", out v) && v == "1";
            awake.Checked = s.TryGetValue("awake", out v) && v == "1";
            mute.Checked = s.TryGetValue("mute", out v) && v == "1";
            autoView.Checked = s.TryGetValue("autoView", out v) && v == "1";
        }

        void SaveOptions()
        {
            Core.SaveSettings(new Dictionary<string, string>
            {
                { "scrcpy", Core.Scrcpy ?? "" },
                { "screenOff", screenOff.Checked ? "1" : "0" },
                { "awake", awake.Checked ? "1" : "0" },
                { "mute", mute.Checked ? "1" : "0" },
                { "autoView", autoView.Checked ? "1" : "0" },
                { "wireless", Wireless.Save() },
                { "usbnet", UsbNet.Save() },
                { "gnirehtet", UsbNet.Exe ?? "" }
            });
        }

        void Shutdown()
        {
            closing = true;
            tick.Stop();
            SaveOptions();
            dock.Close();
            wake.Set();
            foreach (var r in recordings.Values) Win32.Interrupt(r);
            foreach (var tile in tiles.Values) { tile.Stopped = true; try { tile.Process.Kill(); } catch { } }
            foreach (var t in terminals.Values) t.Stop();
            UsbNet.Shutdown(null);
        }
    }
}
