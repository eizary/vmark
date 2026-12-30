# VMark License SDK (Java)

Offline verifier for VMark licences and signed revocation lists. Requires
Java 17+ and has no runtime dependencies.

## Install

Maven:

```xml
<dependency>
  <groupId>io.github.eizary</groupId>
  <artifactId>vmark-license-sdk</artifactId>
  <version>0.1.0</version>
</dependency>
```

Gradle:

```kotlin
implementation("io.github.eizary:vmark-license-sdk:0.1.0")
```

## Usage

```java
import dev.vmark.license.VerificationResult;
import dev.vmark.license.VmarkLicense;
import dev.vmark.license.VerifyOptions;

import java.util.Map;

Map<String, String> keysByKid = Map.of(activeKid, activePem, retiredKid, retiredPem);

VerificationResult result = VmarkLicense.verify(
    licenseText,
    keysByKid,
    VerifyOptions.builder()
        .fingerprint(machineId)
        .minimumVersion("1.5.0")
        .statusList(statusListText)
        .build());

if (!result.isValid()) {
    throw new IllegalStateException(result.getReason().code());
}
```

Use `VmarkLicense.verify(licenseText, publicKeyPem, options)` when only one
public key is bundled.

## Error codes

`malformed`, `unsupported_version`, `bad_signature`, `expired`,
`fingerprint_mismatch`, `version_too_old`, `status_list_malformed`,
`status_list_bad_signature`, `status_list_expired`, `workspace_mismatch`,
`revoked`.

## Documentation

See `docs/developer-guide.md` in the repository for the full protocol and
rotation guidance. Licensed under Apache-2.0.
