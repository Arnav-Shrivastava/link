using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using Windows.Win32;
using Windows.Win32.UI.Shell;

namespace LinkHelper;

/// <summary>Lists and starts the apps in the Start menu, for both desktop and Store apps.</summary>
internal static class Apps
{
    private static HashSet<string> _known = [];

    public static unsafe JsonObject List()
    {
        JsonArray apps = [];
        HashSet<string> known = [];
        Guid folderId = PInvoke.FOLDERID_AppsFolder, itemId = typeof(IShellItem).GUID;
        Guid handlerId = PInvoke.BHID_EnumItems, enumeratorId = typeof(IEnumShellItems).GUID;
        PInvoke.SHGetKnownFolderItem(&folderId, 0, default, &itemId, out object folder).ThrowOnFailure();
        ((IShellItem)folder).BindToHandler(null, &handlerId, &enumeratorId, out void* enumerator);
        IEnumShellItems items = Take<IEnumShellItems>(enumerator);
        IShellItem[] next = new IShellItem[1];
        while (true)
        {
            uint fetched = 0;
            items.Next(1, next, &fetched);
            if (fetched == 0) break;
            string name = Read(next[0], SIGDN.SIGDN_NORMALDISPLAY), id = Read(next[0], SIGDN.SIGDN_PARENTRELATIVEPARSING);
            if (name.Length > 0 && known.Add(id)) apps.Add(new JsonObject { ["id"] = id, ["name"] = name });
        }
        _known = known;
        return new() { ["apps"] = apps };
    }

    public static void Launch(string id)
    {
        // Only IDs that the Start menu itself listed: this must never become a way to run commands.
        if (_known.Count == 0) List();
        if (!_known.Contains(id)) throw new HelperException("not_found", "That app is not in the Start menu.");
        ProcessStartInfo start = new(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"));
        start.ArgumentList.Add($@"shell:AppsFolder\{id}");
        using Process? process = Process.Start(start);
    }

    private static unsafe T Take<T>(void* pointer)
    {
        try { return (T)Marshal.GetObjectForIUnknown((nint)pointer); }
        finally { Marshal.Release((nint)pointer); }
    }

    private static unsafe string Read(IShellItem item, SIGDN kind)
    {
        item.GetDisplayName(kind, out var text);
        try { return text.ToString(); }
        finally { Marshal.FreeCoTaskMem((nint)text.Value); }
    }
}
