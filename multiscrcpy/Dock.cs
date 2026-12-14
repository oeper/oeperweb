// Docking like Android Studio: every part of the window (device list, terminal, each screen) is a tab that can be dragged
// beside, above, below or onto another, pulled out into its own window, resized, hidden and brought back. It is remembered.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace MultiScrcpy
{
    // one box of the arrangement: a split with boxes inside (Kids), or a group of tabs (Panes)
    public class Node
    {
        public bool Vertical;          // split: the boxes are stacked instead of side by side
        public List<Node> Kids;
        public List<string> Panes;
        public string Active;
        public bool Home;              // where new screens go; shows the hint while there are none
        public double Size = 300;      // pixels along the split it is in
    }

    public class WindowModel
    {
        public int X, Y, Width, Height;
        public bool Full;              // main window was maximised
        public bool Separate;          // a window of its own in the taskbar, not floating over the main one
        public Node Root;
    }

    public class LayoutModel
    {
        public WindowModel Main = new WindowModel();
        public List<WindowModel> Floats = new List<WindowModel>();
        public List<string> Hidden = new List<string>();
        public string Toolbar = "Top";
    }

    public class LayoutFile
    {
        public LayoutModel Current;
        public Dictionary<string, LayoutModel> Saved = new Dictionary<string, LayoutModel>();
    }

    // something that can be docked
    class Pane
    {
        public string Id;
        public Func<string> Title;
        public Control Content;
        public Action Close;                              // screens stop, tools hide
        public Action Selected;
        public Action<ToolStripItemCollection> Menu;      // extra right-click entries
        public Func<Size> Shape;                          // what a floating window should be proportioned like
        public bool Screen { get { return Id.StartsWith("screen:"); } }
    }

    enum Side { Center, Left, Right, Top, Bottom }

    // where a dragged tab would land
    class Drop
    {
        public WindowModel Window;     // null = a new floating window
        public Node Group;             // null with a window = that edge of the whole window
        public Side Side;
        public int Index = -1;
        public Rectangle Preview;      // on the screen
    }

    class DockManager
    {
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);

        public readonly Dictionary<string, Pane> Panes = new Dictionary<string, Pane>();
        public readonly DockSite Area;                    // the main window's
        public LayoutModel Layout;
        public Node Maximized;
        public string Focused;                            // the pane whose tab is marked
        public Action<Form> NewWindow;                    // lets the owner add its own behaviour to floating windows
        public Action ToolbarMoved;
        readonly Form main;
        readonly Dictionary<WindowModel, FloatForm> floats = new Dictionary<WindowModel, FloatForm>();
        Dictionary<string, LayoutModel> saved = new Dictionary<string, LayoutModel>();
        bool arranging, closing;

        public DockManager(Form main)
        {
            this.main = main;
            Area = new DockSite(this) { Dock = DockStyle.Fill };
            Load();
            Area.Model = Layout.Main;
        }

        public void Later(Action action) { Area.BeginInvoke(action); }

        public int Scale(int pixels) { return Area.LogicalToDeviceUnits(pixels); }

        // ---------- what is there ----------

        public bool Present(string id) { return Panes.ContainsKey(id) && !Layout.Hidden.Contains(id); }

        public List<string> PresentIn(Node group) { return group.Panes.FindAll(Present); }

        static void Walk(Node node, Action<Node> visit)
        {
            if (node == null) return;
            visit(node);
            if (node.Kids != null) foreach (var kid in node.Kids.ToArray()) Walk(kid, visit);
        }

        static List<Node> Groups(Node root)
        {
            var result = new List<Node>();
            Walk(root, n => { if (n.Panes != null) result.Add(n); });
            return result;
        }

        bool HasScreen(Node node)
        {
            return Groups(node).Exists(g => g.Panes.Exists(id => id.StartsWith("screen:") && Present(id)));
        }

        public bool Visible(Node node, Node root)
        {
            if (node.Panes != null) return node.Panes.Exists(Present) || (node.Home && !HasScreen(root));
            return node.Kids.Exists(k => Visible(k, root));
        }

        // boxes with screens (or the empty screen area) take the room that is left; tool boxes keep their size
        public bool Flex(Node node, Node root)
        {
            if (node.Panes != null) return (node.Home && !HasScreen(root)) || HasScreen(node);
            return node.Kids.Exists(k => Visible(k, root) && Flex(k, root));
        }

        static Node Parent(Node root, Node child)
        {
            Node found = null;
            Walk(root, n => { if (n.Kids != null && n.Kids.Contains(child)) found = n; });
            return found;
        }

        IEnumerable<WindowModel> Windows()
        {
            yield return Layout.Main;
            foreach (var w in Layout.Floats.ToArray()) yield return w;
        }

        bool Find(string id, out WindowModel window, out Node group)
        {
            foreach (var w in Windows())
                foreach (var g in Groups(w.Root))
                    if (g.Panes.Contains(id)) { window = w; group = g; return true; }
            window = null;
            group = null;
            return false;
        }

        public DockSite SiteOf(WindowModel window)
        {
            FloatForm form;
            if (window == Layout.Main) return Area;
            return floats.TryGetValue(window, out form) ? form.Area : null;
        }

        static Node Group(string id) { return new Node { Panes = new List<string> { id }, Active = id }; }

        Node HomeGroup()
        {
            var home = Groups(Layout.Main.Root).Find(g => g.Home);
            if (home != null) return home;
            home = new Node { Panes = new List<string>(), Home = true };
            Split(Layout.Main, Layout.Main.Root, Side.Right, home, 0, 0);
            return home;
        }

        // ---------- changing the arrangement ----------

        // remember what every box measures now, so that a change starts from what is seen
        public void Freeze()
        {
            foreach (var window in Windows())
            {
                var site = SiteOf(window);
                if (site == null || Maximized != null) continue;
                foreach (var pair in site.Rects)
                {
                    var parent = Parent(window.Root, pair.Key);
                    if (parent != null && parent.Kids.FindAll(k => site.Rects.ContainsKey(k)).Count > 1)
                        pair.Key.Size = parent.Vertical ? pair.Value.Height : pair.Value.Width;
                }
            }
        }

        void Split(WindowModel window, Node target, Side side, Node fresh, double extent, double wanted)
        {
            if (window.Root == null) { window.Root = fresh; return; }
            bool vertical = side == Side.Top || side == Side.Bottom, before = side == Side.Left || side == Side.Top;
            var parent = Parent(window.Root, target);
            double old = target.Size;
            if (extent <= 0) extent = old;
            fresh.Size = wanted > 0 ? Math.Min(wanted, extent / 2) : extent / 2;
            target.Size = extent - fresh.Size;
            if (parent != null && parent.Vertical == vertical)
                parent.Kids.Insert(parent.Kids.IndexOf(target) + (before ? 0 : 1), fresh);
            else
            {
                var split = new Node { Vertical = vertical, Size = old, Kids = new List<Node>() };
                split.Kids.Add(before ? fresh : target);
                split.Kids.Add(before ? target : fresh);
                if (parent == null) window.Root = split;
                else parent.Kids[parent.Kids.IndexOf(target)] = split;
            }
        }

        void SplitEdge(WindowModel window, Side side, Node fresh, double wanted)
        {
            var root = window.Root;
            var site = SiteOf(window);
            bool vertical = side == Side.Top || side == Side.Bottom, before = side == Side.Left || side == Side.Top;
            double extent = site == null ? 0 : vertical ? site.Height : site.Width;
            if (extent < 300) extent = Scale(vertical ? 720 : 1180);
            if (wanted <= 0 || wanted > extent / 2) wanted = extent / 3;
            if (root != null && root.Kids != null && root.Vertical == vertical)
            {
                fresh.Size = wanted;
                root.Kids.Insert(before ? 0 : root.Kids.Count, fresh);
            }
            else Split(window, root, side, fresh, extent, wanted);
        }

        void RemoveNode(WindowModel window, Node node)
        {
            var parent = Parent(window.Root, node);
            if (parent == null) { window.Root = null; return; }
            parent.Kids.Remove(node);
            if (parent.Kids.Count != 1) return;
            var only = parent.Kids[0];
            only.Size = parent.Size;
            var grand = Parent(window.Root, parent);
            if (grand == null) { window.Root = only; return; }
            int at = grand.Kids.IndexOf(parent);
            grand.Kids[at] = only;
            if (only.Kids == null || only.Vertical != grand.Vertical) return;
            double sum = 0;
            foreach (var kid in only.Kids) sum += kid.Size;
            foreach (var kid in only.Kids) kid.Size = kid.Size / Math.Max(1, sum) * only.Size;
            grand.Kids.RemoveAt(at);
            grand.Kids.InsertRange(at, only.Kids);
        }

        void Detach(string id)
        {
            WindowModel window;
            Node group;
            if (!Find(id, out window, out group)) return;
            group.Panes.Remove(id);
            if (group.Panes.Count == 0 && !group.Home) RemoveNode(window, group);
            if (window != Layout.Main && window.Root == null) Layout.Floats.Remove(window);
        }

        void Unmaximize()
        {
            if (Maximized == null) return;
            Maximized = null;
            Refresh();
        }

        public void Move(string id, Drop drop)
        {
            WindowModel from;
            Node source;
            Unmaximize();
            if (!Find(id, out from, out source)) return;
            if (drop.Window == null) { Float(id, drop.Preview, false); return; }
            if (drop.Group == source && drop.Side != Side.Center && source.Panes.Count == 1) return;
            Freeze();
            var site = SiteOf(from);
            Rectangle was;
            bool known = site.Rects.TryGetValue(source, out was);
            bool screen = id.StartsWith("screen:");
            bool vertical = drop.Side == Side.Top || drop.Side == Side.Bottom;
            double wanted = !screen && known ? (vertical ? was.Height : was.Width) : 0;
            Rectangle target;
            double extent = drop.Group != null && SiteOf(drop.Window).Rects.TryGetValue(drop.Group, out target) ? (vertical ? target.Height : target.Width) : 0;
            int index = drop.Index;
            if (drop.Group == source && drop.Side == Side.Center && index > source.Panes.IndexOf(id)) index--;

            if (drop.Group == null && drop.Window.Root != null && Groups(drop.Window.Root).Count == 1 && source.Panes.Count == 1 && from == drop.Window) return;
            if (drop.Group == source && drop.Side == Side.Center) { source.Panes.Remove(id); }
            else Detach(id);

            if (drop.Group == null) SplitEdge(drop.Window, drop.Side, Group(id), wanted);
            else if (drop.Side == Side.Center)
            {
                drop.Group.Panes.Insert(index < 0 || index > drop.Group.Panes.Count ? drop.Group.Panes.Count : index, id);
                drop.Group.Active = id;
            }
            else
            {
                var fresh = Group(id);
                Split(drop.Window, drop.Group, drop.Side, fresh, extent, wanted);
            }
            Refresh();
        }

        public void Float(string id, Rectangle where, bool separate)
        {
            Unmaximize();
            Freeze();
            Detach(id);
            Layout.Floats.Add(new WindowModel { X = where.X, Y = where.Y, Width = where.Width, Height = where.Height, Separate = separate, Root = Group(id) });
            Refresh();
        }

        public Rectangle FloatBounds(string id, Point at)
        {
            WindowModel window;
            Node group;
            var size = new Size(Scale(320), Scale(620));
            Rectangle now;
            if (Find(id, out window, out group) && SiteOf(window) != null && SiteOf(window).Rects.TryGetValue(group, out now))
                size = new Size(Math.Max(Scale(260), now.Width), Math.Max(Scale(220), now.Height));
            // a screen floats in the shape of its device, not of the box it happened to be in
            var shape = Panes.ContainsKey(id) && Panes[id].Shape != null ? Panes[id].Shape() : Size.Empty;
            if (!shape.IsEmpty)
            {
                var room = System.Windows.Forms.Screen.FromPoint(at).WorkingArea;
                double fit = Math.Min(Math.Min(Scale(680), room.Height * 0.85) / shape.Height, Math.Min(Scale(900), room.Width * 0.7) / shape.Width);
                size = new Size(Math.Max(Scale(240), (int)(shape.Width * fit)) + Scale(16), (int)(shape.Height * fit) + Scale(68));
            }
            return new Rectangle(at.X - Scale(60), at.Y - Scale(12), size.Width, size.Height);
        }

        // puts a pane where it goes when nobody has said otherwise
        void Place(string id)
        {
            if (id == "devices" || id == "terminal")
            {
                SplitEdge(Layout.Main, id == "devices" ? Side.Left : Side.Right, Group(id), Scale(id == "devices" ? 330 : 350));
                return;
            }
            var groups = Groups(Layout.Main.Root).FindAll(g => HasScreen(g) && !g.Panes.Contains(id));
            if (groups.Count == 0)
            {
                var home = HomeGroup();
                home.Panes.Add(id);
                home.Active = id;
                return;
            }
            // beside the last screen, up to three in a row, then underneath
            var last = groups[groups.Count - 1];
            var parent = Parent(Layout.Main.Root, last);
            int row = parent != null && !parent.Vertical ? parent.Kids.FindAll(HasScreen).Count : 1;
            var fresh = Group(id);
            Split(Layout.Main, last, row < 3 ? Side.Right : Side.Bottom, fresh, 0, 0);
            var split = Parent(Layout.Main.Root, fresh);
            if (split != null) foreach (var kid in split.Kids) if (HasScreen(kid)) kid.Size = 300;
        }

        public void Add(Pane pane)
        {
            Panes[pane.Id] = pane;
            pane.Content.Dock = DockStyle.None;
            pane.Content.Visible = false;
            WindowModel window;
            Node group;
            if (Find(pane.Id, out window, out group)) group.Active = pane.Id;
            else Place(pane.Id);
            Refresh();
        }

        // the pane is gone, but its place is remembered for next time
        public void Remove(string id)
        {
            Pane pane;
            if (!Panes.TryGetValue(id, out pane)) return;
            Panes.Remove(id);
            pane.Content.Parent = null;
            Refresh();
        }

        public void Hide(string id)
        {
            if (!Layout.Hidden.Contains(id)) Layout.Hidden.Add(id);
            Refresh();
        }

        public void Show(string id)
        {
            Layout.Hidden.Remove(id);
            WindowModel window;
            Node group;
            if (!Panes.ContainsKey(id)) return;
            if (Find(id, out window, out group)) group.Active = id;
            else Place(id);
            Maximized = null;
            Refresh();
        }

        public void Toggle(string id)
        {
            if (Layout.Hidden.Contains(id)) Show(id); else Hide(id);
        }

        public void ToggleMaximize(Node group)
        {
            if (Maximized == null) { Freeze(); Maximized = group; }
            else Maximized = null;
            Refresh();
        }

        // gathers all screens back into the main window in one of the usual shapes
        public void Arrange(string how)
        {
            Unmaximize();
            var ids = new List<string>();
            foreach (var w in Windows())
                foreach (var g in Groups(w.Root))
                    ids.AddRange(g.Panes.FindAll(id => id.StartsWith("screen:") && Present(id)));
            if (ids.Count == 0) return;
            Freeze();
            foreach (var id in ids) Detach(id);
            var home = HomeGroup();
            home.Panes.Add(ids[0]);
            home.Active = ids[0];
            if (how == "tabs") home.Panes.AddRange(ids.GetRange(1, ids.Count - 1));
            else
            {
                int columns = how == "row" ? ids.Count : how == "column" ? 1 : (int)Math.Ceiling(Math.Sqrt(ids.Count));
                var first = new List<Node> { home };
                for (int i = columns; i < ids.Count; i += columns)
                {
                    var below = Group(ids[i]);
                    Split(Layout.Main, first[first.Count - 1], Side.Bottom, below, 0, 0);
                    first.Add(below);
                }
                for (int r = 0; r < first.Count; r++)
                {
                    var left = first[r];
                    for (int i = r * columns + 1; i < Math.Min(ids.Count, (r + 1) * columns); i++)
                    {
                        var next = Group(ids[i]);
                        Split(Layout.Main, left, Side.Right, next, 0, 0);
                        left = next;
                    }
                }
                Walk(Layout.Main.Root, n => { if (n.Kids != null) foreach (var kid in n.Kids) if (HasScreen(kid)) kid.Size = 300; });
            }
            Refresh();
        }

        // ---------- windows ----------

        // brings the windows on screen into line with the arrangement
        public void Refresh()
        {
            if (arranging || closing) return;
            arranging = true;
            try
            {
                if (Maximized != null && (!Windows_Contains(Maximized) || PresentIn(Maximized).Count == 0)) Maximized = null;
                Area.Model = Layout.Main;
                foreach (var model in Layout.Floats)
                    if (!floats.ContainsKey(model) && Groups(model.Root).Exists(g => g.Panes.Exists(Present)))
                        floats[model] = NewFloat(model);
                Area.Relayout();
                foreach (var model in new List<WindowModel>(floats.Keys))
                {
                    var form = floats[model];
                    bool keep = Layout.Floats.Contains(model);
                    bool show = keep && Groups(model.Root).Exists(g => g.Panes.Exists(Present));
                    if (keep) form.Area.Relayout();
                    if (show)
                    {
                        var titles = new List<string>();
                        foreach (var g in Groups(model.Root)) foreach (var id in PresentIn(g)) titles.Add(Panes[id].Title());
                        form.Text = string.Join(", ", titles.ToArray()) + " - multiscrcpy";
                        if (!form.Visible && main.Visible) { if (!model.Separate) form.Owner = main; form.Show(); }
                        continue;
                    }
                    // whatever is still parked in it moves to the main window before it goes
                    var left = new Control[form.Area.Controls.Count];
                    form.Area.Controls.CopyTo(left, 0);
                    foreach (var control in left) { control.Visible = false; control.Parent = Area; }
                    if (keep) { if (form.Visible) form.Hide(); continue; }
                    floats.Remove(model);
                    form.Gone = true;
                    form.Dispose();
                }
            }
            finally { arranging = false; }
        }

        bool Windows_Contains(Node node)
        {
            foreach (var w in Windows()) if (Groups(w.Root).Contains(node)) return true;
            return false;
        }

        public void Invalidate()
        {
            Area.Invalidate();
            foreach (var form in floats.Values) form.Area.Invalidate();
        }

        FloatForm NewFloat(WindowModel model)
        {
            var form = new FloatForm(this, model)
            {
                Font = main.Font, Icon = main.Icon, StartPosition = FormStartPosition.Manual,
                ShowInTaskbar = model.Separate, MinimumSize = new Size(Scale(240), Scale(200))
            };
            form.Bounds = OnScreen(new Rectangle(model.X, model.Y, model.Width, model.Height));
            if (NewWindow != null) NewWindow(form);
            var handle = form.Area.Handle;
            return form;
        }

        public static bool Reachable(Rectangle r)
        {
            foreach (var screen in System.Windows.Forms.Screen.AllScreens)
                if (screen.WorkingArea.IntersectsWith(new Rectangle(r.X, r.Y, r.Width, 40))) return true;
            return false;
        }

        static Rectangle OnScreen(Rectangle r)
        {
            if (r.Width < 100 || r.Height < 100) r.Size = new Size(360, 640);
            if (!Reachable(r)) r.Location = new Point(120, 80);
            return r;
        }

        // closing a floating window closes what is in it; their places are remembered
        public void CloseAll(WindowModel window)
        {
            var ids = new List<string>();
            foreach (var g in Groups(window.Root)) ids.AddRange(PresentIn(g));
            foreach (var id in ids) if (Panes.ContainsKey(id)) Panes[id].Close();
        }

        // ---------- dragging ----------

        public Drop Target(Point screen, string id)
        {
            var top = Win32.GetAncestor(WindowFromPoint(screen), 2);
            WindowModel window = null;
            if (top == main.Handle) window = Layout.Main;
            foreach (var pair in floats) if (pair.Value.Handle == top) window = pair.Key;
            if (window == null)
            {
                var bounds = FloatBounds(id, screen);
                return new Drop { Preview = bounds };
            }
            var site = SiteOf(window);
            var p = site.PointToClient(screen);
            if (!site.ClientRectangle.Contains(p)) return null;

            int edge = Scale(16);
            var all = site.ClientRectangle;
            Side? side = p.X < edge ? Side.Left : p.X > all.Width - edge ? Side.Right : p.Y > all.Height - edge ? Side.Bottom : (Side?)null;
            if (side != null)
                return new Drop { Window = window, Side = side.Value, Preview = site.RectangleToScreen(Half(all, side.Value, 3)) };

            foreach (var group in site.GroupRects)
            {
                if (!group.Value.Contains(p)) continue;
                var rect = group.Value;
                if (p.Y < rect.Y + site.TabHeight)
                {
                    int index = group.Key.Panes.Count;
                    foreach (var tab in site.Tabs)
                        if (tab.Group == group.Key && p.X < tab.Bounds.X + tab.Bounds.Width / 2) { index = group.Key.Panes.IndexOf(tab.Id); break; }
                    return new Drop { Window = window, Group = group.Key, Side = Side.Center, Index = index, Preview = site.RectangleToScreen(new Rectangle(rect.X, rect.Y, rect.Width, site.TabHeight)) };
                }
                double x = (p.X - rect.X) / (double)rect.Width, y = (p.Y - rect.Y) / (double)rect.Height;
                double near = Math.Min(Math.Min(x, 1 - x), Math.Min(y, 1 - y));
                var at = near > 0.27 ? Side.Center : near == x ? Side.Left : near == 1 - x ? Side.Right : near == y ? Side.Top : Side.Bottom;
                return new Drop { Window = window, Group = group.Key, Side = at, Preview = site.RectangleToScreen(at == Side.Center ? rect : Half(rect, at, 2)) };
            }
            return null;
        }

        static Rectangle Half(Rectangle r, Side side, int parts)
        {
            if (side == Side.Left) return new Rectangle(r.X, r.Y, r.Width / parts, r.Height);
            if (side == Side.Right) return new Rectangle(r.Right - r.Width / parts, r.Y, r.Width / parts, r.Height);
            if (side == Side.Top) return new Rectangle(r.X, r.Y, r.Width, r.Height / parts);
            return new Rectangle(r.X, r.Bottom - r.Height / parts, r.Width, r.Height / parts);
        }

        // ---------- menus ----------

        public void ShowTabMenu(string id, Node group, DockSite site, Point at)
        {
            var menu = new ContextMenuStrip();
            var pane = Panes[id];
            var items = menu.Items;
            if (pane.Menu != null) { pane.Menu(items); items.Add(new ToolStripSeparator()); }
            bool floating = site.Model != Layout.Main;
            var here = site.PointToScreen(at);
            Item(items, "Float", delegate { Float(id, FloatBounds(id, new Point(here.X + Scale(40), here.Y + Scale(20))), false); });
            Item(items, "Open in a window", delegate { Float(id, FloatBounds(id, new Point(here.X + Scale(40), here.Y + Scale(20))), true); });
            if (floating) Item(items, "Dock in the main window", delegate { Unmaximize(); Freeze(); Detach(id); Place(id); Refresh(); });
            if (PresentIn(group).Count > 1)
            {
                Item(items, "Split right", delegate { Move(id, new Drop { Window = site.Model, Group = group, Side = Side.Right }); });
                Item(items, "Split down", delegate { Move(id, new Drop { Window = site.Model, Group = group, Side = Side.Bottom }); });
            }
            var to = new ToolStripMenuItem("Move to");
            foreach (var each in new[] { Side.Left, Side.Right, Side.Top, Side.Bottom })
            {
                var side = each;
                Item(to.DropDownItems, side.ToString(), delegate { Unmaximize(); Move(id, new Drop { Window = Layout.Main, Side = side }); });
            }
            items.Add(to);
            Item(items, Maximized == null ? "Maximize" : "Restore", delegate { ToggleMaximize(group); });
            items.Add(new ToolStripSeparator());
            Item(items, pane.Screen ? "Stop viewing" : "Hide", delegate { pane.Close(); });
            menu.Closed += delegate { Later(menu.Dispose); };
            menu.Show(site, at);
        }

        static ToolStripMenuItem Item(ToolStripItemCollection items, string text, Action click)
        {
            var item = new ToolStripMenuItem(text);
            item.Click += delegate { click(); };
            items.Add(item);
            return item;
        }

        public void FillMenu(ToolStripItemCollection items)
        {
            items.Clear();
            Item(items, "Devices", delegate { Toggle("devices"); }).Checked = !Layout.Hidden.Contains("devices");
            Item(items, "adb terminal", delegate { Toggle("terminal"); }).Checked = !Layout.Hidden.Contains("terminal");
            items.Add(new ToolStripSeparator());
            Item(items, "Screens side by side", delegate { Arrange("row"); });
            Item(items, "Screens stacked", delegate { Arrange("column"); });
            Item(items, "Screens in a grid", delegate { Arrange("grid"); });
            Item(items, "Screens as tabs", delegate { Arrange("tabs"); });
            items.Add(new ToolStripSeparator());
            var bar = new ToolStripMenuItem("Toolbar");
            foreach (var each in new[] { "Top", "Bottom", "Left", "Right" })
            {
                var where = each;
                Item(bar.DropDownItems, where, delegate { Layout.Toolbar = where; if (ToolbarMoved != null) ToolbarMoved(); }).Checked = Layout.Toolbar == where;
            }
            items.Add(bar);
            items.Add(new ToolStripSeparator());
            Item(items, "Save this layout as...", SaveAs);
            if (saved.Count > 0)
            {
                var use = new ToolStripMenuItem("Use a saved layout");
                var drop = new ToolStripMenuItem("Delete a saved layout");
                foreach (var each in saved.Keys)
                {
                    var name = each;
                    Item(use.DropDownItems, name, delegate { Apply(Copy(saved[name])); });
                    Item(drop.DropDownItems, name, delegate { saved.Remove(name); Save(); });
                }
                items.Add(use);
                items.Add(drop);
            }
            Item(items, "Restore the default layout", delegate { Apply(Default()); });
        }

        void SaveAs()
        {
            using (var dialog = new Form { Text = "Save layout", Icon = main.Icon, Font = main.Font, FormBorderStyle = FormBorderStyle.FixedDialog, StartPosition = FormStartPosition.CenterParent, MinimizeBox = false, MaximizeBox = false })
            {
                dialog.ClientSize = new Size(Scale(300), Scale(84));
                var box = new TextBox { Location = new Point(Scale(12), Scale(14)), Width = Scale(276), Text = "Layout " + (saved.Count + 1), MaxLength = 40 };
                var ok = new Button { Text = "Save", DialogResult = DialogResult.OK, Location = new Point(Scale(198), Scale(48)), Size = new Size(Scale(90), Scale(28)) };
                dialog.Controls.Add(box);
                dialog.Controls.Add(ok);
                dialog.AcceptButton = ok;
                if (dialog.ShowDialog(main) != DialogResult.OK || box.Text.Trim().Length == 0) return;
                Capture();
                saved[box.Text.Trim()] = Copy(Layout);
                Save();
            }
        }

        void Apply(LayoutModel layout)
        {
            Maximized = null;
            var bounds = Layout.Main;
            // the screens in the main window stay parented; floating windows are rebuilt
            Layout = layout;
            Layout.Main.X = bounds.X; Layout.Main.Y = bounds.Y; Layout.Main.Width = bounds.Width; Layout.Main.Height = bounds.Height;
            Area.Model = Layout.Main;
            Refresh();
            WindowModel window;
            Node group;
            foreach (var id in new List<string>(Panes.Keys))
                if (!Find(id, out window, out group)) Place(id);
            if (ToolbarMoved != null) ToolbarMoved();
            Refresh();
        }

        // ---------- remembering ----------

        static string FilePath { get { return Path.Combine(Core.SettingsDir, "layout.json"); } }

        LayoutModel Default()
        {
            var layout = new LayoutModel();
            layout.Main.Root = new Node { Kids = new List<Node>() };
            layout.Main.Root.Kids.Add(new Node { Panes = new List<string> { "devices" }, Active = "devices", Size = Scale(330) });
            layout.Main.Root.Kids.Add(new Node { Panes = new List<string>(), Home = true, Size = Scale(600) });
            layout.Main.Root.Kids.Add(new Node { Panes = new List<string> { "terminal" }, Active = "terminal", Size = Scale(350) });
            return layout;
        }

        static LayoutModel Copy(LayoutModel layout)
        {
            var json = new JavaScriptSerializer();
            return json.Deserialize<LayoutModel>(json.Serialize(layout));
        }

        // a file that was edited or cut short must not stop the app from opening
        static bool Sound(Node node, int depth)
        {
            if (node == null || depth > 20 || (node.Kids == null) == (node.Panes == null)) return false;
            return node.Kids == null || (node.Kids.Count > 0 && node.Kids.TrueForAll(k => Sound(k, depth + 1)));
        }

        static bool Sound(LayoutModel layout)
        {
            return layout != null && layout.Main != null && layout.Floats != null && layout.Hidden != null && Sound(layout.Main.Root, 0)
                && layout.Floats.TrueForAll(f => f != null && Sound(f.Root, 0));
        }

        void Load()
        {
            try
            {
                var file = new JavaScriptSerializer().Deserialize<LayoutFile>(File.ReadAllText(FilePath));
                if (Sound(file.Current)) Layout = file.Current;
                foreach (var pair in file.Saved) if (Sound(pair.Value)) saved[pair.Key] = pair.Value;
            }
            catch { }
            if (Layout == null) Layout = Default();
        }

        // note where the windows are now
        void Capture()
        {
            var r = main.WindowState == FormWindowState.Normal ? main.Bounds : main.RestoreBounds;
            Layout.Main.X = r.X; Layout.Main.Y = r.Y; Layout.Main.Width = r.Width; Layout.Main.Height = r.Height;
            Layout.Main.Full = main.WindowState == FormWindowState.Maximized;
            foreach (var pair in floats)
            {
                var f = pair.Value.WindowState == FormWindowState.Normal ? pair.Value.Bounds : pair.Value.RestoreBounds;
                pair.Key.X = f.X; pair.Key.Y = f.Y; pair.Key.Width = f.Width; pair.Key.Height = f.Height;
            }
            Freeze();
        }

        public void Save()
        {
            try
            {
                Directory.CreateDirectory(Core.SettingsDir);
                File.WriteAllText(FilePath, new JavaScriptSerializer().Serialize(new LayoutFile { Current = Layout, Saved = saved }));
            }
            catch { }
        }

        public void Close()
        {
            Capture();
            Save();
            closing = true;
        }
    }

    class FloatForm : Form
    {
        public readonly DockSite Area;
        public bool Gone;
        readonly DockManager dock;
        readonly WindowModel model;

        public FloatForm(DockManager dock, WindowModel model)
        {
            this.dock = dock;
            this.model = model;
            Area = new DockSite(dock) { Dock = DockStyle.Fill, Model = model };
            Controls.Add(Area);
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!Gone && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                BeginInvoke((Action)delegate { dock.CloseAll(model); });
            }
            base.OnFormClosing(e);
        }
    }

    // the blue shade that shows where a dragged tab will go
    class DropShade : Form
    {
        public DropShade()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(53, 116, 240);
            Opacity = 0.35;
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        // looking for the window under the pointer must see past the shade
        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x84) { m.Result = new IntPtr(-1); return; }
            base.WndProc(ref m);
        }

        protected override CreateParams CreateParams
        {
            get
            {
                var c = base.CreateParams;
                c.ExStyle |= 0x00000008 | 0x00000020 | 0x00000080 | 0x00080000 | 0x08000000;   // top, click-through, no taskbar, layered, no focus
                return c;
            }
        }
    }

    class Tab
    {
        public string Id;
        public Node Group;
        public Rectangle Bounds, Cross;
    }

    class Divider
    {
        public Node Split, First, Second;
        public Rectangle Bounds;
    }

    // one window's worth of the arrangement: draws the tab strips and the gaps, and places the panes between them
    class DockSite : Panel
    {
        public WindowModel Model;
        public readonly Dictionary<Node, Rectangle> Rects = new Dictionary<Node, Rectangle>();
        public readonly Dictionary<Node, Rectangle> GroupRects = new Dictionary<Node, Rectangle>();
        public readonly List<Tab> Tabs = new List<Tab>();
        readonly List<Divider> dividers = new List<Divider>();
        readonly DockManager dock;
        DropShade shade;
        Divider resizing;
        double firstSize, secondSize;
        Point pressed;
        Tab held;
        bool dragging, onCross;

        public DockSite(DockManager dock)
        {
            this.dock = dock;
            DoubleBuffered = true;
            ResizeRedraw = true;
            BackColor = Color.FromArgb(16, 17, 20);
        }

        public int TabHeight { get { return LogicalToDeviceUnits(28); } }

        public void Relayout()
        {
            Rects.Clear();
            GroupRects.Clear();
            Tabs.Clear();
            dividers.Clear();
            var shown = new List<Control>();
            if (Model != null && Model.Root != null && ClientSize.Width > 0 && ClientSize.Height > 0)
            {
                var root = Model.Root;
                if (dock.Maximized != null && Contains(root, dock.Maximized)) root = dock.Maximized;
                if (dock.Visible(root, Model.Root)) Place(root, ClientRectangle, shown);
            }
            foreach (Control c in Controls) if (!shown.Contains(c)) c.Visible = false;
            Invalidate();
        }

        static bool Contains(Node node, Node find)
        {
            return node == find || (node.Kids != null && node.Kids.Exists(k => Contains(k, find)));
        }

        void Place(Node node, Rectangle rect, List<Control> shown)
        {
            Rects[node] = rect;
            if (node.Panes != null)
            {
                GroupRects[node] = rect;
                var present = dock.PresentIn(node);
                if (present.Count == 0) return;
                var active = present.Contains(node.Active) ? node.Active : present[0];
                var widths = new List<int>();
                int total = 0;
                foreach (var id in present)
                {
                    int w = TextRenderer.MeasureText(dock.Panes[id].Title(), Font).Width + LogicalToDeviceUnits(36);
                    widths.Add(w);
                    total += w;
                }
                double squeeze = total > rect.Width ? rect.Width / (double)total : 1;
                int x = rect.X, cross = LogicalToDeviceUnits(22);
                var body = new Rectangle(rect.X, rect.Y + TabHeight, rect.Width, Math.Max(0, rect.Height - TabHeight));
                for (int i = 0; i < present.Count; i++)
                {
                    var tab = new Tab { Id = present[i], Group = node, Bounds = new Rectangle(x, rect.Y, (int)(widths[i] * squeeze), TabHeight) };
                    tab.Cross = new Rectangle(tab.Bounds.Right - cross - 2, tab.Bounds.Y + (TabHeight - cross) / 2, cross, cross);
                    Tabs.Add(tab);
                    x += tab.Bounds.Width;
                    var content = dock.Panes[present[i]].Content;
                    if (content.Parent != this) { content.Visible = false; content.Parent = this; }
                    content.Bounds = body;
                    content.Visible = present[i] == active;
                    shown.Add(content);
                }
                return;
            }

            var kids = node.Kids.FindAll(k => dock.Visible(k, Model.Root));
            if (kids.Count == 0) return;
            int gap = LogicalToDeviceUnits(5);
            int room = Math.Max(0, (node.Vertical ? rect.Height : rect.Width) - gap * (kids.Count - 1));
            var flex = kids.FindAll(k => dock.Flex(k, Model.Root));
            if (flex.Count == 0) flex = kids;
            double kept = 0, weight = 0;
            foreach (var k in kids) if (flex.Contains(k)) weight += Math.Max(1, k.Size); else kept += k.Size;
            double spare = room - Math.Min(room * 0.6, LogicalToDeviceUnits(140) * flex.Count);
            double shrink = kept > spare && kept > 0 ? spare / kept : 1;
            double rest = room - kept * shrink;
            int at = node.Vertical ? rect.Y : rect.X, end = at + (node.Vertical ? rect.Height : rect.Width);
            for (int i = 0; i < kids.Count; i++)
            {
                var k = kids[i];
                int length = i == kids.Count - 1 ? end - at : (int)Math.Round(flex.Contains(k) ? rest * Math.Max(1, k.Size) / weight : k.Size * shrink);
                Place(k, node.Vertical ? new Rectangle(rect.X, at, rect.Width, length) : new Rectangle(at, rect.Y, length, rect.Height), shown);
                at += length;
                if (i == kids.Count - 1) continue;
                dividers.Add(new Divider { Split = node, First = k, Second = kids[i + 1], Bounds = node.Vertical ? new Rectangle(rect.X, at, rect.Width, gap) : new Rectangle(at, rect.Y, gap, rect.Height) });
                at += gap;
            }
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            if (Model != null) Relayout();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            foreach (var group in GroupRects)
            {
                if (dock.PresentIn(group.Key).Count == 0)
                {
                    TextRenderer.DrawText(g, "Double-click a device to view it here.\nDrop an APK on this window to install it.", Font, group.Value, Color.Gray,
                        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
                    continue;
                }
                using (var brush = new SolidBrush(Color.FromArgb(43, 45, 48))) g.FillRectangle(brush, group.Value.X, group.Value.Y, group.Value.Width, TabHeight);
            }
            foreach (var tab in Tabs)
            {
                var content = dock.Panes.ContainsKey(tab.Id) ? dock.Panes[tab.Id].Content : null;
                if (content == null) continue;
                bool active = content.Visible;
                if (active)
                {
                    using (var brush = new SolidBrush(Color.FromArgb(62, 65, 70))) g.FillRectangle(brush, tab.Bounds);
                    using (var brush = new SolidBrush(dock.Focused == tab.Id ? Color.FromArgb(53, 116, 240) : Color.FromArgb(120, 123, 128)))
                        g.FillRectangle(brush, tab.Bounds.X, tab.Bounds.Bottom - LogicalToDeviceUnits(2), tab.Bounds.Width, LogicalToDeviceUnits(2));
                }
                var text = new Rectangle(tab.Bounds.X + LogicalToDeviceUnits(8), tab.Bounds.Y, Math.Max(0, tab.Cross.X - tab.Bounds.X - LogicalToDeviceUnits(8)), tab.Bounds.Height);
                TextRenderer.DrawText(g, dock.Panes[tab.Id].Title(), Font, text, active ? Color.White : Color.FromArgb(170, 173, 178),
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
                TextRenderer.DrawText(g, "✕", Font, tab.Cross, Color.FromArgb(160, 163, 168), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
            }
        }

        // ---------- the mouse: tabs and splitters ----------

        Tab TabAt(Point p) { return Tabs.Find(t => t.Bounds.Contains(p)); }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            var tab = TabAt(e.Location);
            if (tab == null)
            {
                var divider = dividers.Find(s => Grip(s).Contains(e.Location));
                if (divider == null || e.Button != MouseButtons.Left) return;
                dock.Freeze();
                resizing = divider;
                pressed = e.Location;
                firstSize = divider.First.Size;
                secondSize = divider.Second.Size;
                Capture = true;
                return;
            }
            var pane = dock.Panes[tab.Id];
            if (e.Button == MouseButtons.Middle) { dock.Later(pane.Close); return; }
            onCross = e.Button == MouseButtons.Left && tab.Cross.Contains(e.Location);
            held = tab;
            pressed = e.Location;
            if (onCross) return;
            var group = tab.Group;
            if (group.Active != tab.Id) { group.Active = tab.Id; dock.Refresh(); }
            if (pane.Selected != null) pane.Selected();
            if (e.Button != MouseButtons.Right) return;
            held = null;
            dock.ShowTabMenu(tab.Id, group, this, e.Location);
        }

        Rectangle Grip(Divider s)
        {
            var r = s.Bounds;
            r.Inflate(s.Split.Vertical ? 0 : 2, s.Split.Vertical ? 2 : 0);
            return r;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (resizing != null)
            {
                bool vertical = resizing.Split.Vertical;
                double by = vertical ? e.Y - pressed.Y : e.X - pressed.X, least = LogicalToDeviceUnits(90);
                by = Math.Max(Math.Min(least - firstSize, 0), Math.Min(Math.Max(secondSize - least, 0), by));
                resizing.First.Size = firstSize + by;
                resizing.Second.Size = secondSize - by;
                var keep = resizing;
                Relayout();
                resizing = keep;
                Update();
                return;
            }
            if (held != null && !onCross && e.Button == MouseButtons.Left)
            {
                var size = SystemInformation.DragSize;
                if (!dragging && (Math.Abs(e.X - pressed.X) > size.Width || Math.Abs(e.Y - pressed.Y) > size.Height)) { dragging = true; Capture = true; Cursor = Cursors.Hand; }
                if (!dragging) return;
                var drop = dock.Target(PointToScreen(e.Location), held.Id);
                if (shade == null) shade = new DropShade();
                if (drop == null) { shade.Hide(); return; }
                shade.Bounds = drop.Preview;
                if (!shade.Visible) shade.Show();
                shade.Bounds = drop.Preview;
                return;
            }
            var over = dividers.Find(s => Grip(s).Contains(e.Location));
            Cursor = over == null ? Cursors.Default : over.Split.Vertical ? Cursors.HSplit : Cursors.VSplit;
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            var tab = held;
            bool drag = dragging, cross = onCross;
            Cancel();
            if (tab == null || e.Button != MouseButtons.Left || !dock.Panes.ContainsKey(tab.Id)) return;
            if (drag)
            {
                var drop = dock.Target(PointToScreen(e.Location), tab.Id);
                if (drop != null) dock.Later(delegate { dock.Move(tab.Id, drop); });
            }
            else if (cross && tab.Cross.Contains(e.Location)) dock.Later(dock.Panes[tab.Id].Close);
        }

        void Cancel()
        {
            held = null;
            dragging = onCross = false;
            resizing = null;
            Cursor = Cursors.Default;
            if (shade != null) { shade.Dispose(); shade = null; }
            Capture = false;
        }

        protected override void OnMouseCaptureChanged(EventArgs e)
        {
            base.OnMouseCaptureChanged(e);
            if (!Capture && (dragging || resizing != null)) Cancel();
        }

        protected override void OnMouseDoubleClick(MouseEventArgs e)
        {
            base.OnMouseDoubleClick(e);
            var tab = TabAt(e.Location);
            if (tab == null || e.Button != MouseButtons.Left || tab.Cross.Contains(e.Location)) return;
            Cancel();
            dock.ToggleMaximize(tab.Group);
        }
    }
}
