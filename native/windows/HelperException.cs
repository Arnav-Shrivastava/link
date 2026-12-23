namespace LinkHelper;

/// <summary>A refusal or failure with one of the codes in src/shared/helper-protocol.ts.</summary>
internal sealed class HelperException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}
