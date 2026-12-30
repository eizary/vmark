namespace VMark.License;

/// <summary>Optional checks applied after the signature is verified.</summary>
public sealed class VerifyOptions
{
    public string? Fingerprint { get; init; }

    public string? MinimumVersion { get; init; }

    public string? StatusList { get; init; }

    /// <summary>Unix seconds used for expiry checks. Defaults to the system clock.</summary>
    public long? Now { get; init; }
}
