# vmark-license

Offline verifier for VMark licences and signed revocation lists. Requires
Python 3.9+ and depends on `cryptography` for Ed25519 verification.

## Install

```bash
pip install vmark-license
```

## Usage

```python
from vmark_license import VerifyOptions, verify_license

result = verify_license(
    license_text,
    {active_kid: active_pem, retired_kid: retired_pem},
    VerifyOptions(
        fingerprint=machine_id,
        minimum_version="1.5.0",
        status_list=status_list_text,
    ),
)

if not result.valid:
    raise RuntimeError(result.reason.value)

payload = result.payload
```

Pass a single PEM string instead of the mapping when only one public key is
bundled: `verify_license(text, public_key_pem, options)`.

## Error codes

`malformed`, `unsupported_version`, `bad_signature`, `expired`,
`fingerprint_mismatch`, `version_too_old`, `status_list_malformed`,
`status_list_bad_signature`, `status_list_expired`, `workspace_mismatch`,
`revoked`.

## Documentation

See `docs/developer-guide.md` in the repository for the full protocol and
rotation guidance. Licensed under Apache-2.0.
