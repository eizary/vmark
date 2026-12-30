namespace VMark.License;

/// <summary>Decoded licence payload. Only trust these values after a successful verification.</summary>
public sealed class LicensePayload
{
    internal LicensePayload(
        int version,
        string lid,
        string tid,
        string? pid,
        IReadOnlyList<string> features,
        long seats,
        long iat,
        long exp,
        string? fp,
        string kid,
        string? av)
    {
        Version = version;
        Lid = lid;
        Tid = tid;
        Pid = pid;
        Features = features;
        Seats = seats;
        Iat = iat;
        Exp = exp;
        Fp = fp;
        Kid = kid;
        Av = av;
    }

    public int Version { get; }

    public string Lid { get; }

    public string Tid { get; }

    public string? Pid { get; }

    public IReadOnlyList<string> Features { get; }

    public long Seats { get; }

    public long Iat { get; }

    public long Exp { get; }

    public string? Fp { get; }

    public string Kid { get; }

    public string? Av { get; }
}
