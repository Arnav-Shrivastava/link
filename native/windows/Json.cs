using System.Text.Json.Nodes;

namespace LinkHelper;

internal static class Json
{
    public static JsonObject Rect(NativeRect rect) => new()
    {
        ["x"] = rect.Left,
        ["y"] = rect.Top,
        ["width"] = Math.Max(0, rect.Width),
        ["height"] = Math.Max(0, rect.Height),
    };

    public static int Int(this JsonObject data, string name) =>
        data[name] is JsonValue value && value.TryGetValue(out int number) ? number : throw Invalid(name);

    public static string Text(this JsonObject data, string name) =>
        data[name] is JsonValue value && value.TryGetValue(out string? text) ? text : throw Invalid(name);

    private static HelperException Invalid(string name) => new("invalid_request", $"Missing or invalid: {name}.");
}
