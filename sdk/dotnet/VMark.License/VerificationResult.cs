namespace VMark.License;

/// <summary>Outcome of a licence check. The payload is present whenever parsing succeeded.</summary>
public sealed class VerificationResult
{
    internal VerificationResult(bool valid, FailureReason? reason, LicensePayload? payload)
    {
        IsValid = valid;
        Reason = reason;
        Payload = payload;
    }

    public bool IsValid { get; }

    public FailureReason? Reason { get; }

    public LicensePayload? Payload { get; }
}
