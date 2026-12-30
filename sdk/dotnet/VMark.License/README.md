# VMark.License

Offline verifier for VMark licences and signed revocation lists. Targets
.NET 8 and depends on BouncyCastle.Cryptography for Ed25519 verification.

## Install

```bash
dotnet add package VMark.License --version 0.1.0
```

## Usage

```csharp
using VMark.License;

var keysByKid = new Dictionary<string, string>
{
    [activeKid] = activePem,
    [retiredKid] = retiredPem
};

VerificationResult result = VmarkLicense.Verify(
    licenseText,
    keysByKid,
    new VerifyOptions
    {
        Fingerprint = machineId,
        MinimumVersion = "1.5.0",
        StatusList = statusListText
    });

if (!result.IsValid)
{
    throw new InvalidOperationException(result.Reason?.Code());
}
```

Use `VmarkLicense.Verify(licenseText, publicKeyPem, options)` when only one
public key is bundled.

## Error codes

`malformed`, `unsupported_version`, `bad_signature`, `expired`,
`fingerprint_mismatch`, `version_too_old`, `status_list_malformed`,
`status_list_bad_signature`, `status_list_expired`, `workspace_mismatch`,
`revoked`.

## Documentation

See `docs/developer-guide.md` in the repository for the full protocol and
rotation guidance. Licensed under Apache-2.0.
