package dev.vmark.license;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

/**
 * Dependency-free vector runner for local checks and CI smoke tests.
 *
 * <p>Usage: {@code java dev.vmark.license.VectorRunner [path-to-vectors.json]}</p>
 */
public final class VectorRunner {
    private VectorRunner() {
    }

    public static void main(String[] args) throws Exception {
        Path path = args.length > 0
                ? Path.of(args[0])
                : Path.of("..", "..", "test-vectors", "protocol-vectors.json");
        if (!Files.exists(path)) {
            System.err.println("Vector file not found: " + path.toAbsolutePath());
            System.exit(1);
        }

        Map<String, Object> document =
                Json.object(Json.parse(Files.readString(path, StandardCharsets.UTF_8)));
        Map<String, String> keys = new HashMap<>();
        for (Object entry : Json.array(document.get("keys"))) {
            Map<String, Object> key = Json.object(entry);
            keys.put(Json.string(key.get("kid")), Json.string(key.get("publicKey")));
        }

        long now = Json.number(document.get("now"));
        int failures = 0;
        int total = 0;

        for (Object entry : Json.array(document.get("licenses"))) {
            total += 1;
            Map<String, Object> vector = Json.object(entry);
            String name = Json.string(vector.get("name"));
            Map<String, Object> options = Json.object(vector.get("options"));
            Map<String, Object> expect = Json.object(vector.get("expect"));

            VerifyOptions verifyOptions = VerifyOptions.builder()
                    .fingerprint(Json.optionalString(options.get("fingerprint")))
                    .minimumVersion(Json.optionalString(options.get("minimumVersion")))
                    .statusList(Json.optionalString(options.get("statusList")))
                    .now(now);

            VerificationResult result =
                    VmarkLicense.verify(Json.string(vector.get("text")), keys, verifyOptions);
            String actualReason = result.getReason() == null ? null : result.getReason().code();
            String expectedReason = Json.optionalString(expect.get("reason"));

            boolean passed = Boolean.TRUE.equals(expect.get("valid")) == result.isValid()
                    && (expectedReason == null ? actualReason == null : expectedReason.equals(actualReason));

            if (passed && expect.get("lid") != null) {
                passed = result.getPayload() != null
                        && Json.string(expect.get("lid")).equals(result.getPayload().getLid());
            }

            if (!passed) {
                failures += 1;
                System.err.println("FAIL " + name + " expected valid=" + expect.get("valid")
                        + " reason=" + expectedReason + ", got valid=" + result.isValid()
                        + " reason=" + actualReason);
            }
        }

        if (failures > 0) {
            System.err.println(failures + " of " + total + " vectors failed");
            System.exit(1);
        }
        System.out.println("All " + total + " protocol vectors passed");
    }
}
