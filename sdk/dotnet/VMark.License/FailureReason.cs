namespace VMark.License;

/// <summary>Reasons a licence or revocation list can be rejected.</summary>
public enum FailureReason
{
    Malformed,
    UnsupportedVersion,
    BadSignature,
    Expired,
    FingerprintMismatch,
    VersionTooOld,
    StatusListMalformed,
    StatusListBadSignature,
    StatusListExpired,
    WorkspaceMismatch,
    Revoked
}

public static class FailureReasonExtensions
{
    /// <summary>Stable machine readable code shared by every VMark SDK.</summary>
    public static string Code(this FailureReason reason) => reason switch
    {
        FailureReason.Malformed => "malformed",
        FailureReason.UnsupportedVersion => "unsupported_version",
        FailureReason.BadSignature => "bad_signature",
        FailureReason.Expired => "expired",
        FailureReason.FingerprintMismatch => "fingerprint_mismatch",
        FailureReason.VersionTooOld => "version_too_old",
        FailureReason.StatusListMalformed => "status_list_malformed",
        FailureReason.StatusListBadSignature => "status_list_bad_signature",
        FailureReason.StatusListExpired => "status_list_expired",
        FailureReason.WorkspaceMismatch => "workspace_mismatch",
        FailureReason.Revoked => "revoked",
        _ => "malformed"
    };
}
