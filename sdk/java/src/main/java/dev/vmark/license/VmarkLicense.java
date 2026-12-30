package dev.vmark.license;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Offline verifier for VMark licences and signed revocation lists.
 *
 * <p>The class has no runtime dependencies: Ed25519 comes from the JDK and the
 * small JSON reader is bundled. Licences use the
 * {@code VM-LIC-1.<payload>.<signature>} envelope, revocation lists use
 * {@code VM-LSL-1.<payload>.<signature>}.</p>
 */
public final class VmarkLicense {
    private static final String LICENSE_PREFIX = "VM-LIC-1";
    private static final String STATUS_LIST_PREFIX = "VM-LSL-1";
    private static final int LICENSE_VERSION = 1;
    private static final int STATUS_LIST_VERSION = 1;

    private VmarkLicense() {
    }

    /** Verifies with one public key, regardless of the {@code kid} in the payload. */
    public static VerificationResult verify(String licenseText, String publicKeyPem) {
        return verify(licenseText, publicKeyPem, VerifyOptions.builder());
    }

    public static VerificationResult verify(String licenseText, String publicKeyPem, VerifyOptions options) {
        return verifyInternal(
                licenseText,
                Collections.<String, String>emptyMap(),
                publicKeyPem,
                options == null ? VerifyOptions.builder() : options);
    }

    /** Selects the public key by the signed {@code kid}, which supports rotation. */
    public static VerificationResult verify(String licenseText, Map<String, String> publicKeysByKid) {
        return verify(licenseText, publicKeysByKid, VerifyOptions.builder());
    }

    public static VerificationResult verify(
            String licenseText,
            Map<String, String> publicKeysByKid,
            VerifyOptions options) {
        return verifyInternal(
                licenseText,
                publicKeysByKid == null ? Collections.<String, String>emptyMap() : publicKeysByKid,
                null,
                options == null ? VerifyOptions.builder() : options);
    }

    private static VerificationResult verifyInternal(
            String licenseText,
            Map<String, String> keysByKid,
            String singleKeyPem,
            VerifyOptions options) {
        if (licenseText == null) {
            return VerificationResult.invalid(FailureReason.MALFORMED, null);
        }

        String[] parts = licenseText.trim().split("\\.", -1);
        if (parts.length != 3 || !LICENSE_PREFIX.equals(parts[0])) {
            return VerificationResult.invalid(FailureReason.MALFORMED, null);
        }

        Map<String, Object> raw;
        try {
            byte[] bytes = Base64.getUrlDecoder().decode(parts[1]);
            raw = Json.object(Json.parse(new String(bytes, StandardCharsets.UTF_8)));
        } catch (RuntimeException error) {
            return VerificationResult.invalid(FailureReason.MALFORMED, null);
        }

        LicensePayload payload;
        try {
            payload = LicensePayload.fromJson(raw);
        } catch (RuntimeException error) {
            return VerificationResult.invalid(FailureReason.MALFORMED, null);
        }

        if (payload.getVersion() != LICENSE_VERSION) {
            return VerificationResult.invalid(FailureReason.UNSUPPORTED_VERSION, payload);
        }

        String publicKeyPem = singleKeyPem != null ? singleKeyPem : keysByKid.get(payload.getKid());
        if (!verifySignature(parts[0] + "." + parts[1], parts[2], publicKeyPem)) {
            return VerificationResult.invalid(FailureReason.BAD_SIGNATURE, payload);
        }

        long now = options.nowSeconds();
        if (payload.getExp() <= now) {
            return VerificationResult.invalid(FailureReason.EXPIRED, payload);
        }

        String fingerprint = options.fingerprint();
        if (payload.getFp() != null && fingerprint != null
                && !normalizeFingerprint(payload.getFp()).equals(normalizeFingerprint(fingerprint))) {
            return VerificationResult.invalid(FailureReason.FINGERPRINT_MISMATCH, payload);
        }

        if (payload.getAv() != null && options.minimumVersion() != null
                && compareVersions(payload.getAv(), options.minimumVersion()) < 0) {
            return VerificationResult.invalid(FailureReason.VERSION_TOO_OLD, payload);
        }

        if (options.statusList() != null) {
            VerificationResult listResult =
                    checkStatusList(options.statusList(), payload, keysByKid, singleKeyPem, now);
            if (listResult != null) {
                return listResult;
            }
        }

        return VerificationResult.valid(payload);
    }

    private static VerificationResult checkStatusList(
            String text,
            LicensePayload license,
            Map<String, String> keysByKid,
            String singleKeyPem,
            long now) {
        String[] parts = text.trim().split("\\.", -1);
        if (parts.length != 3 || !STATUS_LIST_PREFIX.equals(parts[0])) {
            return VerificationResult.invalid(FailureReason.STATUS_LIST_MALFORMED, license);
        }

        Map<String, Object> raw;
        try {
            byte[] bytes = Base64.getUrlDecoder().decode(parts[1]);
            raw = Json.object(Json.parse(new String(bytes, StandardCharsets.UTF_8)));
        } catch (RuntimeException error) {
            return VerificationResult.invalid(FailureReason.STATUS_LIST_MALFORMED, license);
        }

        int version;
        String kid;
        String tid;
        long exp;
        List<Object> revoked;
        try {
            version = (int) Json.number(raw.get("v"));
            kid = Json.string(raw.get("kid"));
            tid = Json.string(raw.get("tid"));
            exp = Json.number(raw.get("exp"));
            revoked = Json.array(raw.get("rev"));
        } catch (RuntimeException error) {
            return VerificationResult.invalid(FailureReason.STATUS_LIST_MALFORMED, license);
        }

        if (version != STATUS_LIST_VERSION) {
            return VerificationResult.invalid(FailureReason.STATUS_LIST_MALFORMED, license);
        }

        String publicKeyPem = singleKeyPem != null ? singleKeyPem : keysByKid.get(kid);
        if (!verifySignature(parts[0] + "." + parts[1], parts[2], publicKeyPem)) {
            return VerificationResult.invalid(FailureReason.STATUS_LIST_BAD_SIGNATURE, license);
        }
        if (exp <= now) {
            return VerificationResult.invalid(FailureReason.STATUS_LIST_EXPIRED, license);
        }
        if (!license.getTid().equals(tid)) {
            return VerificationResult.invalid(FailureReason.WORKSPACE_MISMATCH, license);
        }

        for (Object entry : revoked) {
            try {
                String lid = Json.string(Json.object(entry).get("lid"));
                if (license.getLid().equals(lid)) {
                    return VerificationResult.invalid(FailureReason.REVOKED, license);
                }
            } catch (RuntimeException error) {
                return VerificationResult.invalid(FailureReason.STATUS_LIST_MALFORMED, license);
            }
        }

        return null;
    }

    private static boolean verifySignature(String signed, String signatureBase64, String publicKeyPem) {
        if (publicKeyPem == null || publicKeyPem.isEmpty()) {
            return false;
        }
        try {
            PublicKey publicKey = loadPublicKey(publicKeyPem);
            Signature verifier = Signature.getInstance("Ed25519");
            verifier.initVerify(publicKey);
            verifier.update(signed.getBytes(StandardCharsets.US_ASCII));
            return verifier.verify(Base64.getUrlDecoder().decode(signatureBase64));
        } catch (Exception error) {
            return false;
        }
    }

    private static PublicKey loadPublicKey(String pem) throws Exception {
        String base64 = pem
                .replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replaceAll("\\s", "");
        byte[] der = Base64.getDecoder().decode(base64);
        return KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(der));
    }

    static String normalizeFingerprint(String value) {
        StringBuilder builder = new StringBuilder();
        for (char current : value.trim().toLowerCase(Locale.ROOT).toCharArray()) {
            if ((current >= '0' && current <= '9') || (current >= 'a' && current <= 'z')) {
                builder.append(current);
            }
        }
        return builder.toString();
    }

    static int compareVersions(String left, String right) {
        String[] a = left.split("\\.");
        String[] b = right.split("\\.");
        int length = Math.max(a.length, b.length);
        for (int position = 0; position < length; position += 1) {
            long x = parseSegment(position < a.length ? a[position] : "0");
            long y = parseSegment(position < b.length ? b[position] : "0");
            if (x != y) {
                return x > y ? 1 : -1;
            }
        }
        return 0;
    }

    private static long parseSegment(String value) {
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException error) {
            return 0L;
        }
    }
}
