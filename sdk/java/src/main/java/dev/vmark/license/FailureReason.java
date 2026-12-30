package dev.vmark.license;

/** Reasons a licence or revocation list can be rejected. */
public enum FailureReason {
    MALFORMED("malformed"),
    UNSUPPORTED_VERSION("unsupported_version"),
    BAD_SIGNATURE("bad_signature"),
    EXPIRED("expired"),
    FINGERPRINT_MISMATCH("fingerprint_mismatch"),
    VERSION_TOO_OLD("version_too_old"),
    STATUS_LIST_MALFORMED("status_list_malformed"),
    STATUS_LIST_BAD_SIGNATURE("status_list_bad_signature"),
    STATUS_LIST_EXPIRED("status_list_expired"),
    WORKSPACE_MISMATCH("workspace_mismatch"),
    REVOKED("revoked");

    private final String code;

    FailureReason(String code) {
        this.code = code;
    }

    public String code() {
        return code;
    }

    @Override
    public String toString() {
        return code;
    }
}
