using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;

namespace LinkHelper;

/// <summary>Finds windows and decides whether input may go to them.</summary>
internal sealed class Desktop(uint ownerProcess)
{
    private static readonly HashSet<string> ShellClasses = ["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"];

    public nint? Active()
    {
        // Link's own pill is often in front, so look for the first ordinary window below it.
        nint foreground = Root(Native.GetForegroundWindow());
        if (foreground != 0 && IsOrdinary(foreground)) return foreground;
        foreach (nint window in All()) if (!Native.IsIconic(window)) return window;
        return null;
    }

    /// <summary>Ordinary application windows, front to back.</summary>
    public List<nint> All()
    {
        List<nint> found = [];
        Native.EnumWindows((window, _) =>
        {
            if (IsOrdinary(window)) found.Add(window);
            return true;
        }, 0);
        return found;
    }

    /// <summary>Menus and dropdowns are separate windows that belong to the same app.</summary>
    public List<nint> Popups(nint main)
    {
        List<nint> found = [];
        uint process = ProcessOf(main);
        Native.EnumWindows((window, _) =>
        {
            if (window == main || !Native.IsWindowVisible(window) || IsCloaked(window)) return true;
            if (ProcessOf(window) != process) return true;
            const long caption = 0x00C00000, popup = 0x80000000;
            long style = Native.GetWindowLong(window, -16);
            bool isPopup = (style & popup) != 0 && (style & caption) != caption;
            if (isPopup && !Bounds(window).IsEmpty) found.Add(window);
            return true;
        }, 0);
        return found;
    }

    public JsonObject Describe(nint window)
    {
        NativeRect bounds = Bounds(window);
        uint process = ProcessOf(window);
        return new JsonObject
        {
            ["handle"] = window.ToString(),
            ["title"] = Title(window),
            ["appName"] = AppName(process),
            ["processId"] = process,
            ["bounds"] = Json.Rect(bounds),
            ["elevated"] = IsElevated(process),
        };
    }

    public nint Require(string? handle)
    {
        if (!nint.TryParse(handle, out nint window) || !Native.IsWindow(window))
            throw new HelperException("not_found", "That window is no longer open.");
        return window;
    }

    /// <summary>Refuses unless the window is safe to act on.</summary>
    public void RequireAllowed(nint window)
    {
        uint process = ProcessOf(window);
        if (process == ownerProcess)
            throw new HelperException("blocked_own_window", "Link does not act on its own windows.");
        if (IsElevated(process))
            throw new HelperException("blocked_elevated_window", "That window runs as administrator.");
    }

    /// <summary>Refuses unless the topmost window at a point belongs to the expected window.</summary>
    public void RequireAt(nint expected, int x, int y)
    {
        nint actual = Root(Native.WindowFromPoint(new() { X = x, Y = y }));
        if (actual == 0) throw new HelperException("target_changed", "There is no window at that point.");
        RequireAllowed(actual);
        if (!BelongsTo(actual, expected))
            throw new HelperException("target_changed", "Another window is covering the target.");
    }

    public void RequireForeground(nint expected)
    {
        nint actual = Root(Native.GetForegroundWindow());
        if (actual == 0) throw new HelperException("target_changed", "No window has focus.");
        RequireAllowed(actual);
        if (!BelongsTo(actual, expected))
            throw new HelperException("target_changed", "Another window took focus.");
    }

    public void Focus(nint window)
    {
        RequireAllowed(window);
        if (Native.IsIconic(window)) Native.ShowWindow(window, 9);
        for (int attempt = 0; attempt < 5; attempt++)
        {
            if (Root(Native.GetForegroundWindow()) == window) return;
            // Windows lets a thread change focus only while it shares input with the focused thread.
            uint current = Native.GetCurrentThreadId();
            uint focused = Native.GetWindowThreadProcessId(Native.GetForegroundWindow(), out _);
            bool attached = focused != 0 && focused != current && Native.AttachThreadInput(current, focused, true);
            Native.BringWindowToTop(window);
            Native.SetForegroundWindow(window);
            if (attached) Native.AttachThreadInput(current, focused, false);
            Thread.Sleep(60);
        }
        if (Root(Native.GetForegroundWindow()) != window)
            throw new HelperException("target_changed", "Windows did not let Link switch to that window.");
    }

    public static nint Root(nint window) => window == 0 ? 0 : Native.GetAncestor(window, 2);

    public static NativeRect Bounds(nint window)
    {
        // The extended frame bounds leave out the invisible resize border.
        if (Native.DwmGetWindowAttribute(window, 9, out NativeRect frame, 16) == 0 && !frame.IsEmpty) return frame;
        Native.GetWindowRect(window, out NativeRect rect);
        return rect;
    }

    public static uint ProcessOf(nint window)
    {
        Native.GetWindowThreadProcessId(window, out uint process);
        return process;
    }

    private static bool BelongsTo(nint actual, nint expected) =>
        actual == expected
        || Native.GetAncestor(actual, 3) == expected
        || ProcessOf(actual) == ProcessOf(expected);

    private bool IsOrdinary(nint window)
    {
        if (!Native.IsWindowVisible(window) || IsCloaked(window)) return false;
        if (ProcessOf(window) == ownerProcess || Bounds(window).IsEmpty) return false;
        const long toolWindow = 0x80, noActivate = 0x08000000, appWindow = 0x40000;
        long extended = Native.GetWindowLong(window, -20);
        if ((extended & (toolWindow | noActivate)) != 0 && (extended & appWindow) == 0) return false;
        StringBuilder name = new(256);
        Native.GetClassName(window, name, name.Capacity);
        return !ShellClasses.Contains(name.ToString()) && Title(window).Length > 0;
    }

    private static bool IsCloaked(nint window) =>
        Native.DwmGetWindowAttribute(window, 14, out int cloaked, 4) == 0 && cloaked != 0;

    private static string Title(nint window)
    {
        StringBuilder text = new(512);
        Native.GetWindowText(window, text, text.Capacity);
        return text.ToString();
    }

    /// <summary>True for administrator processes, and whenever Windows will not say.</summary>
    public static bool IsElevated(uint process)
    {
        nint handle = Native.OpenProcess(0x1000, false, process);
        if (handle == 0) return true;
        try
        {
            if (!Native.OpenProcessToken(handle, 8, out nint token)) return true;
            try
            {
                return !Native.GetTokenInformation(token, 20, out int elevated, 4, out _) || elevated != 0;
            }
            finally { Native.CloseHandle(token); }
        }
        finally { Native.CloseHandle(handle); }
    }

    private static string AppName(uint process)
    {
        nint handle = Native.OpenProcess(0x1000, false, process);
        if (handle == 0) return "unknown";
        try
        {
            StringBuilder path = new(1024);
            uint size = (uint)path.Capacity;
            return Native.QueryFullProcessImageNameW(handle, 0, path, ref size)
                ? Path.GetFileNameWithoutExtension(path.ToString())
                : "unknown";
        }
        finally { Native.CloseHandle(handle); }
    }
}
