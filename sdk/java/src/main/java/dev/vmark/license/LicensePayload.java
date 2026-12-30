package dev.vmark.license;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/** Decoded licence payload. Only trust these values after a successful verification. */
public final class LicensePayload {
    private final int version;
    private final String lid;
    private final String tid;
    private final String pid;
    private final List<String> features;
    private final long seats;
    private final long iat;
    private final long exp;
    private final String fp;
    private final String kid;
    private final String av;

    LicensePayload(
            int version,
            String lid,
            String tid,
            String pid,
            List<String> features,
            long seats,
            long iat,
            long exp,
            String fp,
            String kid,
            String av) {
        this.version = version;
        this.lid = lid;
        this.tid = tid;
        this.pid = pid;
        this.features = Collections.unmodifiableList(new ArrayList<>(features));
        this.seats = seats;
        this.iat = iat;
        this.exp = exp;
        this.fp = fp;
        this.kid = kid;
        this.av = av;
    }

    static LicensePayload fromJson(Map<String, Object> raw) {
        List<String> features = new ArrayList<>();
        for (Object entry : Json.array(raw.get("features"))) {
            features.add(Json.string(entry));
        }
        return new LicensePayload(
                (int) Json.number(raw.get("v")),
                Json.string(raw.get("lid")),
                Json.string(raw.get("tid")),
                Json.optionalString(raw.get("pid")),
                features,
                Json.number(raw.get("seats")),
                Json.number(raw.get("iat")),
                Json.number(raw.get("exp")),
                Json.optionalString(raw.get("fp")),
                Json.string(raw.get("kid")),
                Json.optionalString(raw.get("av")));
    }

    public int getVersion() {
        return version;
    }

    public String getLid() {
        return lid;
    }

    public String getTid() {
        return tid;
    }

    public String getPid() {
        return pid;
    }

    public List<String> getFeatures() {
        return features;
    }

    public long getSeats() {
        return seats;
    }

    public long getIat() {
        return iat;
    }

    public long getExp() {
        return exp;
    }

    public String getFp() {
        return fp;
    }

    public String getKid() {
        return kid;
    }

    public String getAv() {
        return av;
    }
}
