package dev.vmark.license;

/** Optional checks applied after the signature is verified. */
public final class VerifyOptions {
    private String fingerprint;
    private String minimumVersion;
    private String statusList;
    private Long now;

    private VerifyOptions() {
    }

    public static VerifyOptions builder() {
        return new VerifyOptions();
    }

    public VerifyOptions fingerprint(String value) {
        this.fingerprint = value;
        return this;
    }

    public VerifyOptions minimumVersion(String value) {
        this.minimumVersion = value;
        return this;
    }

    public VerifyOptions statusList(String value) {
        this.statusList = value;
        return this;
    }

    /** Unix seconds used for expiry checks. Defaults to the system clock. */
    public VerifyOptions now(long epochSeconds) {
        this.now = epochSeconds;
        return this;
    }

    String fingerprint() {
        return fingerprint;
    }

    String minimumVersion() {
        return minimumVersion;
    }

    String statusList() {
        return statusList;
    }

    long nowSeconds() {
        return now != null ? now : System.currentTimeMillis() / 1000L;
    }
}
