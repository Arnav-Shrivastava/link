using System.Runtime.InteropServices;

namespace LinkHelper;

/// <summary>
/// Notices the user's own Esc key and mouse while a task runs. An interruption latches: every input
/// method refuses until Link arms the watcher again, so a stop cannot lose a race with an action.
/// Other keys are neither inspected nor recorded.
/// </summary>
internal sealed class Watcher
{
    /// <summary>Marks input that Link generates, so it is not mistaken for the user's.</summary>
    public const nuint OwnInput = 0x4C494E4B;
    private const double MoveLimit = 24;
    private const int EscapeKey = 0x1B;
    private const uint Quit = 0x12;

    private readonly Action<string> _notify;
    private readonly HookCallback _mouse, _keyboard;
    private Thread? _thread;
    private uint _threadId;
    private volatile bool _watchMouse, _interrupted;
    private double _moved;
    private long _lastMove, _interruptedAt;

    public Watcher(Action<string> notify)
    {
        _notify = notify;
        _mouse = OnMouse;
        _keyboard = OnKeyboard;
    }

    public void Set(string mode)
    {
        if (mode is not ("off" or "escape" or "full"))
            throw new HelperException("invalid_request", "Unknown watch mode.");
        // Arming again must not erase a stop that Link has not heard about yet.
        if (_interrupted && mode != "off" && Environment.TickCount64 - _interruptedAt < 300)
            throw new HelperException("interrupted", "You interrupted Link.");
        _moved = 0;
        _watchMouse = mode == "full";
        if (mode == "off") Stop();
        else Start();
        _interrupted = false;
    }

    public void ThrowIfInterrupted()
    {
        if (_interrupted) throw new HelperException("interrupted", "You interrupted Link.");
        if (_thread is null) throw new HelperException("interrupted", "Link is not watching for Esc.");
    }

    private void Start()
    {
        if (_thread is not null) return;
        using ManualResetEventSlim ready = new();
        bool hooked = false;
        Thread thread = new(() =>
        {
            _threadId = Native.GetCurrentThreadId();
            nint module = Native.GetModuleHandleW(null);
            nint keyboard = Native.SetWindowsHookExW(13, _keyboard, module, 0);
            nint mouse = Native.SetWindowsHookExW(14, _mouse, module, 0);
            hooked = keyboard != 0 && mouse != 0;
            ready.Set();
            if (hooked) while (Native.GetMessageW(out _, 0, 0, 0) > 0) { }
            if (keyboard != 0) Native.UnhookWindowsHookEx(keyboard);
            if (mouse != 0) Native.UnhookWindowsHookEx(mouse);
        })
        { IsBackground = true, Priority = ThreadPriority.Highest };
        thread.Start();
        ready.Wait();
        // Without a working Esc key Link must not act at all.
        if (!hooked) throw new HelperException("internal", "Link could not watch for the Esc key.");
        _thread = thread;
    }

    private void Stop()
    {
        if (_thread is null) return;
        Native.PostThreadMessageW(_threadId, Quit, 0, 0);
        _thread.Join(1000);
        _thread = null;
    }

    private nint OnKeyboard(int code, nuint w, nint l)
    {
        if (code >= 0 && w is 0x100 or 0x104)
        {
            KeyHook data = Marshal.PtrToStructure<KeyHook>(l);
            if (data.Key == EscapeKey && data.Extra != OwnInput)
            {
                Interrupt("escape_pressed");
            }
        }
        // Always pass the key on: Esc must keep working in the user's apps.
        return Native.CallNextHookEx(0, code, w, l);
    }

    private nint OnMouse(int code, nuint w, nint l)
    {
        if (code >= 0 && _watchMouse && !_interrupted)
        {
            MouseHook data = Marshal.PtrToStructure<MouseHook>(l);
            if (data.Extra != OwnInput)
            {
                if (w == 0x200) AddMovement(data.Point);
                else _moved = MoveLimit;
                if (_moved >= MoveLimit) Interrupt("user_mouse_moved");
            }
        }
        return Native.CallNextHookEx(0, code, w, l);
    }

    private void Interrupt(string reason)
    {
        _interruptedAt = Environment.TickCount64;
        _interrupted = true;
        _notify(reason);
    }

    private void AddMovement(NativePoint next)
    {
        // A desk bump fades out; a deliberate movement adds up.
        long now = Environment.TickCount64;
        if (now - _lastMove > 400) _moved = 0;
        _lastMove = now;
        if (Native.GetCursorPos(out NativePoint current))
            _moved += Math.Sqrt(Math.Pow(next.X - current.X, 2) + Math.Pow(next.Y - current.Y, 2));
    }
}
