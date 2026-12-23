using System.Text.Json.Nodes;
using Windows.Win32.UI.Accessibility;

namespace LinkHelper;

/// <summary>Reads UI Automation elements and gives them short IDs that last for one snapshot.</summary>
internal sealed class UiTree(Desktop windows)
{
    private const int MaxElements = 1200, MaxDepth = 40;

    private static readonly string[] Roles =
    [
        "button", "calendar", "checkbox", "combobox", "edit", "link", "image", "listitem", "list", "menu",
        "menubar", "menuitem", "progressbar", "radio", "scrollbar", "slider", "spinner", "statusbar", "tablist",
        "tab", "text", "toolbar", "tooltip", "tree", "treeitem", "custom", "group", "thumb", "datagrid",
        "dataitem", "document", "splitbutton", "window", "pane", "header", "headeritem", "table", "titlebar",
        "separator", "semanticzoom", "appbar",
    ];
    private static readonly HashSet<string> Structural =
        ["pane", "group", "custom", "window", "thumb", "separator", "scrollbar", "titlebar", "image"];

    private readonly IUIAutomation2 _automation = Create();
    private readonly LinkedList<(string Id, List<IUIAutomationElement> Elements)> _snapshots = new();
    private int _nextSnapshot = 1;

    private static IUIAutomation2 Create()
    {
        IUIAutomation2 automation = (IUIAutomation2)new CUIAutomation8();
        // A frozen app must not freeze Link.
        automation.ConnectionTimeout = 2000;
        automation.TransactionTimeout = 4000;
        return automation;
    }

    public JsonObject Snapshot(nint window)
    {
        JsonArray items = [];
        List<IUIAutomationElement> kept = [];
        bool truncated = false;
        NativeRect desktop = Native.VirtualDesktop();
        IUIAutomationCacheRequest cache = CacheRequest(TreeScope.TreeScope_Subtree);
        foreach (nint root in windows.Popups(window).Prepend(window))
        {
            try
            {
                IUIAutomationElement element = _automation.ElementFromHandleBuildCache(new(root), cache);
                Visit(element, null, 0);
            }
            catch (Exception error) when (error is not HelperException)
            {
                // Some apps do not answer. Say the tree is incomplete rather than failing.
                truncated = true;
            }
        }

        string id = $"s{_nextSnapshot++}";
        _snapshots.AddLast((id, kept));
        if (_snapshots.Count > 2) _snapshots.RemoveFirst();
        return new()
        {
            ["snapshotId"] = id,
            ["window"] = windows.Describe(window),
            ["elements"] = items,
            ["truncated"] = truncated,
        };

        void Visit(IUIAutomationElement element, int? parent, int depth)
        {
            if (kept.Count >= MaxElements || depth > MaxDepth)
            {
                truncated = true;
                return;
            }
            JsonObject data = Describe(element, cached: true);
            NativeRect bounds = ToRect(element, cached: true);
            bool visible = !element.CachedIsOffscreen && !NativeRect.Intersect(bounds, desktop).IsEmpty;
            string role = (string)data["role"]!;
            bool named = ((string)data["name"]!).Length > 0;
            int? self = parent;
            if (visible && (named || !Structural.Contains(role)))
            {
                kept.Add(element);
                self = kept.Count;
                data["id"] = self;
                data["parentId"] = parent;
                items.Add(data);
            }
            IUIAutomationElementArray? children = element.GetCachedChildren();
            if (children is null) return;
            for (int i = 0; i < children.Length; i++) Visit(children.GetElement(i), self, depth + 1);
        }
    }

    /// <summary>Reads the current state of a target immediately before Link acts on it.</summary>
    public JsonObject Inspect(JsonObject target)
    {
        IUIAutomationElement? element = null;
        nint window;
        bool covered = false;
        switch (target.Text("by"))
        {
            case "element":
                element = Find(target.Text("snapshotId"), target.Int("id"));
                NativeRect bounds;
                try { bounds = ToRect(element, cached: false); }
                catch (Exception error) when (error is not HelperException)
                {
                    throw new HelperException("stale_snapshot", "That item is no longer there.");
                }
                if (bounds.IsEmpty) throw new HelperException("stale_snapshot", "That item is no longer visible.");
                window = WindowAt(bounds.Left + bounds.Width / 2, bounds.Top + bounds.Height / 2);
                covered = window == 0;
                break;
            case "point":
                int x = target.Int("x"), y = target.Int("y");
                window = WindowAt(x, y);
                try { element = _automation.ElementFromPoint(new(x, y)); }
                catch (Exception error) when (error is not HelperException) { }
                break;
            case "focus":
                window = Desktop.Root(Native.GetForegroundWindow());
                try { element = _automation.GetFocusedElement(); }
                catch (Exception error) when (error is not HelperException) { }
                break;
            default:
                throw new HelperException("invalid_request", "Unknown target.");
        }

        JsonObject? description = null;
        if (element is not null)
        {
            try
            {
                description = Describe(element, cached: false);
                description["id"] = target["id"]?.DeepClone() ?? 1;
                description["parentId"] = null;
            }
            catch (Exception error) when (error is not HelperException) { description = null; }
        }
        return new()
        {
            ["element"] = description,
            ["window"] = window == 0 ? null : windows.Describe(window),
            ["covered"] = covered,
        };
    }

    /// <summary>Refuses when a password field has focus, and when that cannot be checked.</summary>
    public void RequireNoPasswordFocus()
    {
        bool password;
        try { password = (bool)_automation.GetFocusedElement().CurrentIsPassword; }
        catch (Exception error) when (error is not HelperException)
        {
            throw new HelperException("blocked_password_field", "Link could not check which field has focus.");
        }
        if (password) throw new HelperException("blocked_password_field", "Link does not type into password fields.");
    }

    private static nint WindowAt(int x, int y) => Desktop.Root(Native.WindowFromPoint(new() { X = x, Y = y }));

    private IUIAutomationElement Find(string snapshot, int id)
    {
        foreach ((string key, List<IUIAutomationElement> elements) in _snapshots)
            if (key == snapshot && id >= 1 && id <= elements.Count) return elements[id - 1];
        throw new HelperException("stale_snapshot", "The screen changed since Link last looked.");
    }

    private IUIAutomationCacheRequest CacheRequest(TreeScope scope)
    {
        IUIAutomationCacheRequest cache = _automation.CreateCacheRequest();
        foreach (UIA_PROPERTY_ID property in new[]
        {
            UIA_PROPERTY_ID.UIA_NamePropertyId, UIA_PROPERTY_ID.UIA_ControlTypePropertyId,
            UIA_PROPERTY_ID.UIA_BoundingRectanglePropertyId, UIA_PROPERTY_ID.UIA_IsEnabledPropertyId,
            UIA_PROPERTY_ID.UIA_HasKeyboardFocusPropertyId, UIA_PROPERTY_ID.UIA_IsPasswordPropertyId,
            UIA_PROPERTY_ID.UIA_IsOffscreenPropertyId, UIA_PROPERTY_ID.UIA_ValueValuePropertyId,
            UIA_PROPERTY_ID.UIA_ToggleToggleStatePropertyId,
        }) cache.AddProperty(property);
        cache.TreeScope = scope;
        cache.TreeFilter = _automation.ControlViewCondition;
        return cache;
    }

    private static NativeRect ToRect(IUIAutomationElement element, bool cached)
    {
        var rect = cached ? element.CachedBoundingRectangle : element.CurrentBoundingRectangle;
        return new() { Left = rect.left, Top = rect.top, Right = rect.right, Bottom = rect.bottom };
    }

    private static JsonObject Describe(IUIAutomationElement element, bool cached)
    {
        bool password = (bool)(cached ? element.CachedIsPassword : element.CurrentIsPassword);
        int type = (int)(cached ? element.CachedControlType : element.CurrentControlType) - 50000;
        return new()
        {
            ["role"] = type >= 0 && type < Roles.Length ? Roles[type] : "unknown",
            ["name"] = Clip((cached ? element.CachedName : element.CurrentName).ToString(), 300),
            ["value"] = password ? null : Value(element, cached),
            ["bounds"] = Json.Rect(ToRect(element, cached)),
            ["enabled"] = (bool)(cached ? element.CachedIsEnabled : element.CurrentIsEnabled),
            ["focused"] = (bool)(cached ? element.CachedHasKeyboardFocus : element.CurrentHasKeyboardFocus),
            ["isPassword"] = password,
        };
    }

    private static string? Value(IUIAutomationElement element, bool cached)
    {
        object? Read(UIA_PROPERTY_ID property)
        {
            try { return cached ? element.GetCachedPropertyValue(property) : element.GetCurrentPropertyValue(property); }
            catch (Exception error) when (error is not HelperException) { return null; }
        }
        if (Read(UIA_PROPERTY_ID.UIA_ValueValuePropertyId) is string { Length: > 0 } text) return Clip(text, 300);
        // UI Automation reports 2 (indeterminate) for elements that cannot be toggled.
        return Read(UIA_PROPERTY_ID.UIA_ToggleToggleStatePropertyId) switch { 0 => "off", 1 => "on", _ => null };
    }

    private static string Clip(string? text, int limit) =>
        text is null ? "" : text.Length <= limit ? text : text[..limit];
}
