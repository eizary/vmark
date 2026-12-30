package dev.vmark.license;

/** Outcome of a licence check. The payload is present whenever parsing succeeded. */
public final class VerificationResult {
    private final boolean valid;
    private final FailureReason reason;
    private final LicensePayload payload;

    private VerificationResult(boolean valid, FailureReason reason, LicensePayload payload) {
        this.valid = valid;
        this.reason = reason;
        this.payload = payload;
    }

    static VerificationResult valid(LicensePayload payload) {
        return new VerificationResult(true, null, payload);
    }

    static VerificationResult invalid(FailureReason reason, LicensePayload payload) {
        return new VerificationResult(false, reason, payload);
    }

    public boolean isValid() {
        return valid;
    }

    public FailureReason getReason() {
        return reason;
    }

    public LicensePayload getPayload() {
        return payload;
    }
}
