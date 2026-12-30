package dev.vmark.license;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/** Runs the shared protocol vectors so every SDK stays wire compatible. */
class ProtocolVectorTest {

    @Test
    void matchesSharedProtocolVectors() throws Exception {
        Map<String, Object> document = loadVectors();
        Map<String, String> keys = readKeys(document);
        long now = Json.number(document.get("now"));

        for (Object entry : Json.array(document.get("licenses"))) {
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

            assertEquals(Boolean.TRUE.equals(expect.get("valid")), result.isValid(), name);
            String expectedReason = Json.optionalString(expect.get("reason"));
            String actualReason = result.getReason() == null ? null : result.getReason().code();
            assertEquals(expectedReason, actualReason, name);

            if (expect.get("lid") != null) {
                assertNotNull(result.getPayload(), name);
                assertEquals(Json.string(expect.get("lid")), result.getPayload().getLid(), name);
            }
            if (expect.get("av") != null) {
                assertNotNull(result.getPayload(), name);
                assertEquals(Json.string(expect.get("av")), result.getPayload().getAv(), name);
            }
        }
    }

    @Test
    void acceptsASinglePublicKey() throws Exception {
        Map<String, Object> document = loadVectors();
        Map<String, String> keys = readKeys(document);
        long now = Json.number(document.get("now"));

        Map<String, Object> vector = Json.object(Json.array(document.get("licenses")).get(0));
        String text = Json.string(vector.get("text"));
        VerificationResult selected = VmarkLicense.verify(text, keys, VerifyOptions.builder().now(now));
        assertTrue(selected.isValid());
        assertNotNull(selected.getPayload());

        String publicKey = keys.get(selected.getPayload().getKid());
        VerificationResult single =
                VmarkLicense.verify(text, publicKey, VerifyOptions.builder().now(now));
        assertTrue(single.isValid());
        assertEquals(selected.getPayload().getLid(), single.getPayload().getLid());
    }

    private Map<String, Object> loadVectors() throws Exception {
        String override = System.getProperty("vmark.vectors");
        Path path = override != null && !override.isEmpty()
                ? Path.of(override)
                : Path.of("..", "..", "test-vectors", "protocol-vectors.json");
        assertTrue(Files.exists(path), "vector file missing: " + path.toAbsolutePath());
        return Json.object(Json.parse(Files.readString(path, StandardCharsets.UTF_8)));
    }

    private Map<String, String> readKeys(Map<String, Object> document) {
        Map<String, String> keys = new HashMap<>();
        List<Object> entries = Json.array(document.get("keys"));
        for (Object entry : entries) {
            Map<String, Object> key = Json.object(entry);
            keys.put(Json.string(key.get("kid")), Json.string(key.get("publicKey")));
        }
        return keys;
    }
}
