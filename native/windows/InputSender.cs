using System.Runtime.InteropServices;

namespace LinkHelper;

/// <summary>Sends mouse and keyboard input. Every call checks the target and the watcher first.</summary>
internal sealed class InputSender(Desktop windows, Watcher watcher, UiTree tree)
{
    private const uint KeyUp = 2, Unicode = 4, Extended = 1;

    private static readonly Dictionary<string, ushort> Named = new()
    {
        ["ctrl"] = 0x11, ["shift"] = 0x10, ["alt"] = 0x12, ["meta"] = 0x5B,
        ["enter"] = 0x0D, ["escape"] = 0x1B, ["tab"] = 0x09, ["space"] = 0x20,
        ["backspace"] = 0x08, ["delete"] = 0x2E, ["insert"] = 0x2D, ["home"] = 0x24, ["end"] = 0x23,
        ["pageup"] = 0x21, ["pagedown"] = 0x22, ["up"] = 0x26, ["down"] = 0x28, ["left"] = 0x25, ["right"] = 0x27,
    };
    private static readonly HashSet<ushort> ExtendedKeys = [0x5B, 0x2E, 0x2D, 0x24, 0x23, 0x21, 0x22, 0x26, 0x28, 0x25, 0x27];
    /// <summary>These cannot put characters into a field, so they are allowed in password fields.</summary>
    private static readonly HashSet<string> HarmlessInPassword = ["escape", "tab"];

    public void Click(nint window, int x, int y, string button, int count)
    {
        (uint down, uint up) = button switch
        {
            "left" => (2u, 4u),
            "right" => (8u, 16u),
            _ => throw new HelperException("invalid_request", "Unknown button."),
        };
        if (count is not (1 or 2)) throw new HelperException("invalid_request", "Unknown click count.");
        windows.RequireAt(window, x, y);
        MoveTo(x, y);
        // Hovering can open or move things, so check again right before pressing.
        windows.RequireAt(window, x, y);
        for (int i = 0; i < count; i++)
        {
            watcher.ThrowIfInterrupted();
            Mouse(down);
            Thread.Sleep(20);
            Mouse(up);
            if (i + 1 < count) Thread.Sleep(50);
        }
    }

    public void Drag(nint window, int fromX, int fromY, int toX, int toY)
    {
        windows.RequireAt(window, fromX, fromY);
        windows.RequireAt(window, toX, toY);
        MoveTo(fromX, fromY);
        watcher.ThrowIfInterrupted();
        Mouse(2);
        try
        {
            const int steps = 24;
            for (int i = 1; i <= steps; i++)
            {
                Thread.Sleep(12);
                MoveTo(fromX + (toX - fromX) * i / steps, fromY + (toY - fromY) * i / steps);
            }
            Thread.Sleep(60);
        }
        finally { Mouse(4); }
    }

    public void Scroll(nint window, int x, int y, int deltaX, int deltaY)
    {
        windows.RequireAt(window, x, y);
        MoveTo(x, y);
        for (int i = 0; i < Math.Abs(deltaY); i++) Notch(0x0800, -Math.Sign(deltaY));
        for (int i = 0; i < Math.Abs(deltaX); i++) Notch(0x1000, Math.Sign(deltaX));

        void Notch(uint flag, int direction)
        {
            watcher.ThrowIfInterrupted();
            Mouse(flag, data: 120 * direction);
            Thread.Sleep(25);
        }
    }

    public void Type(nint window, string text)
    {
        string plain = text.Replace("\r\n", "\n");
        for (int i = 0; i < plain.Length; i++)
        {
            watcher.ThrowIfInterrupted();
            windows.RequireForeground(window);
            // Pages can move focus while Link types, so do not check only once.
            if (i % 16 == 0) tree.RequireNoPasswordFocus();
            char character = plain[i];
            if (character == '\n') Tap(0x0D);
            else if (character == '\t') Tap(0x09);
            else
            {
                Key(0, character, Unicode);
                Key(0, character, Unicode | KeyUp);
            }
            Thread.Sleep(4);
        }
    }

    public void Press(nint window, IReadOnlyList<string> keys)
    {
        if (keys.Count is 0 or > 4) throw new HelperException("invalid_request", "Press one to four keys.");
        List<ushort> codes = [.. keys.Select(Code)];
        windows.RequireForeground(window);
        if (!keys.All(HarmlessInPassword.Contains)) tree.RequireNoPasswordFocus();
        watcher.ThrowIfInterrupted();
        int pressed = 0;
        try
        {
            foreach (ushort code in codes)
            {
                KeyDown(code);
                pressed++;
                Thread.Sleep(12);
            }
        }
        finally
        {
            // Never leave a modifier held down.
            while (pressed > 0) KeyRelease(codes[--pressed]);
        }
    }

    private static ushort Code(string key)
    {
        if (Named.TryGetValue(key, out ushort code)) return code;
        if (key.Length > 1 && key[0] == 'f' && int.TryParse(key.AsSpan(1), out int number) && number is >= 1 and <= 24)
            return (ushort)(0x6F + number);
        if (key.Length == 1)
        {
            short scan = Native.VkKeyScanW(key[0]);
            if (scan != -1 && scan >> 8 == 0) return (ushort)(scan & 0xFF);
        }
        throw new HelperException("invalid_request", "Unknown key.");
    }

    private void MoveTo(int x, int y)
    {
        watcher.ThrowIfInterrupted();
        NativeRect desktop = Native.VirtualDesktop();
        int Scale(int value, int size) => (int)Math.Ceiling(value * 65536.0 / size);
        // Absolute, across all monitors. The rounding is corrected below if it lands a pixel off.
        Mouse(0x8001 | 0x4000, Scale(x - desktop.Left, desktop.Width), Scale(y - desktop.Top, desktop.Height));
        Thread.Sleep(15);
        if (Native.GetCursorPos(out NativePoint now) && (now.X != x || now.Y != y)) Native.SetCursorPos(x, y);
    }

    private static void Tap(ushort code)
    {
        KeyDown(code);
        KeyRelease(code);
    }

    private static void KeyDown(ushort code) => Key(code, Scan(code), ExtendedKeys.Contains(code) ? Extended : 0);
    private static void KeyRelease(ushort code) => Key(code, Scan(code), KeyUp | (ExtendedKeys.Contains(code) ? Extended : 0));
    private static ushort Scan(ushort code) => (ushort)Native.MapVirtualKeyW(code, 0);

    private static void Key(ushort code, ushort scan, uint flags) =>
        Send(new Input { Type = 1, Data = new() { Key = new() { Key = code, Scan = scan, Flags = flags, Extra = Watcher.OwnInput } } });

    private static void Mouse(uint flags, int x = 0, int y = 0, int data = 0) =>
        Send(new Input { Type = 0, Data = new() { Mouse = new() { X = x, Y = y, Data = data, Flags = flags, Extra = Watcher.OwnInput } } });

    private static void Send(Input input)
    {
        if (Native.SendInput(1, [input], Marshal.SizeOf<Input>()) != 1)
            throw new HelperException("blocked_secure_input", "Windows blocked the input. A security prompt may be open.");
    }
}
