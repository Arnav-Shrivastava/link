using System.Drawing;
using System.Drawing.Imaging;
using System.Text.Json.Nodes;

namespace LinkHelper;

internal static class Screen
{
    /// <summary>Copies the window and its open menus from the screen. Nothing is written to disk.</summary>
    public static JsonObject Capture(nint window, IEnumerable<nint> popups)
    {
        if (Native.IsIconic(window)) throw new HelperException("not_found", "That window is minimized.");
        NativeRect area = Desktop.Bounds(window);
        foreach (nint popup in popups) area = NativeRect.Union(area, Desktop.Bounds(popup));
        area = NativeRect.Intersect(area, Native.VirtualDesktop());
        if (area.IsEmpty) throw new HelperException("not_found", "That window is off screen.");

        nint screen = Native.GetDC(0), memory = 0, bitmap = 0;
        try
        {
            memory = Native.CreateCompatibleDC(screen);
            bitmap = Native.CreateCompatibleBitmap(screen, area.Width, area.Height);
            nint previous = Native.SelectObject(memory, bitmap);
            const uint copy = 0x00CC0020 | 0x40000000;
            bool copied = Native.BitBlt(memory, 0, 0, area.Width, area.Height, screen, area.Left, area.Top, copy);
            Native.SelectObject(memory, previous);
            if (!copied) throw new HelperException("internal", "Windows refused the screenshot.");
            using Bitmap image = Image.FromHbitmap(bitmap);
            using MemoryStream png = new();
            image.Save(png, ImageFormat.Png);
            return new() { ["png"] = Convert.ToBase64String(png.ToArray()), ["bounds"] = Json.Rect(area) };
        }
        finally
        {
            if (bitmap != 0) Native.DeleteObject(bitmap);
            if (memory != 0) Native.DeleteDC(memory);
            Native.ReleaseDC(0, screen);
        }
    }
}
