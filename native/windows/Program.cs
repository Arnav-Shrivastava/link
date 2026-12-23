using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using LinkHelper;

// One JSON request per line on stdin, one response per line on stdout. See
// src/shared/helper-protocol.ts for the format. Diagnostics never contain screen content.

const int Version = 1;
if (args is not ["--owner", string ownerText] || !uint.TryParse(ownerText, out uint owner))
{
    Console.Error.WriteLine("link-helper is started by Link and is not meant to be run directly.");
    return 2;
}

using StreamReader input = new(Console.OpenStandardInput(), new UTF8Encoding(false));
using StreamWriter output = new(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
Lock outputLock = new();
void Write(JsonObject message)
{
    message["v"] = Version;
    lock (outputLock) output.WriteLine(message.ToJsonString());
}

// Hooks must return quickly, so events are written from another thread.
BlockingCollection<string> events = [];
new Thread(() => { foreach (string name in events.GetConsumingEnumerable()) Write(new() { ["event"] = name }); }) { IsBackground = true }.Start();

Desktop windows = new(owner);
Watcher watcher = new(events.Add);
UiTree tree = new(windows);
InputSender sender = new(windows, watcher, tree);

string? line;
while ((line = input.ReadLine()) is not null)
{
    int id = 0;
    try
    {
        JsonObject request = JsonNode.Parse(line) as JsonObject ?? throw new HelperException("invalid_request", "Not an object.");
        id = request.Int("id");
        if (request.Int("v") != Version) throw new HelperException("invalid_request", "Unknown protocol version.");
        JsonObject parameters = request["params"] as JsonObject ?? throw new HelperException("invalid_request", "Missing params.");
        JsonNode result = Handle(request.Text("method"), parameters);
        Write(new() { ["id"] = id, ["ok"] = true, ["result"] = result });
    }
    catch (HelperException error) { Fail(id, error.Code, error.Message); }
    catch (JsonException) { Fail(id, "invalid_request", "Not valid JSON."); }
    catch (Exception error) { Fail(id, "internal", error.GetType().Name); }
}
watcher.Set("off");
return 0;

void Fail(int id, string code, string message)
{
    if (id > 0) Write(new() { ["id"] = id, ["ok"] = false, ["error"] = new JsonObject { ["code"] = code, ["message"] = message } });
}

JsonNode Handle(string method, JsonObject p)
{
    switch (method)
    {
        case "hello":
            return new JsonObject { ["platform"] = "windows", ["elevated"] = Desktop.IsElevated((uint)Environment.ProcessId) };
        case "permissions":
            return new JsonObject { ["accessibility"] = "not_required", ["screen_recording"] = "not_required" };
        case "activeWindow":
            return new JsonObject { ["window"] = windows.Active() is nint active ? windows.Describe(active) : null };
        case "listWindows":
            return new JsonObject { ["windows"] = new JsonArray([.. windows.All().Select(windows.Describe)]) };
        case "listApps": return Apps.List();
        case "launchApp": Apps.Launch(p.Text("id")); break;
        case "focusWindow": windows.Focus(windows.Require(p.Text("handle"))); break;
        case "capture":
            nint shown = windows.Require(p.Text("handle"));
            return Screen.Capture(shown, windows.Popups(shown));
        case "tree": return tree.Snapshot(windows.Require(p.Text("handle")));
        case "inspect": return tree.Inspect(p["target"] as JsonObject ?? throw new HelperException("invalid_request", "Missing target."));
        case "watch": watcher.Set(p.Text("mode")); break;
        case "click": sender.Click(windows.Require(p.Text("handle")), p.Int("x"), p.Int("y"), p.Text("button"), p.Int("count")); break;
        case "drag": sender.Drag(windows.Require(p.Text("handle")), p.Int("fromX"), p.Int("fromY"), p.Int("toX"), p.Int("toY")); break;
        case "scroll": sender.Scroll(windows.Require(p.Text("handle")), p.Int("x"), p.Int("y"), p.Int("deltaX"), p.Int("deltaY")); break;
        case "type": sender.Type(windows.Require(p.Text("handle")), p.Text("text")); break;
        case "keys":
            JsonArray keys = p["keys"] as JsonArray ?? throw new HelperException("invalid_request", "Missing keys.");
            sender.Press(windows.Require(p.Text("handle")), [.. keys.Select(key => key?.GetValue<string>() ?? "")]);
            break;
        default: throw new HelperException("invalid_request", "Unknown method.");
    }
    return new JsonObject();
}
