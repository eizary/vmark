# VMark License (Go)

Offline verifier for VMark licences and signed revocation lists. Requires
Go 1.21+ and only uses the standard library.

## Install

```bash
go get github.com/eizary/vmark/sdk/go
```

## Usage

```go
import (
	"fmt"

	"github.com/eizary/vmark/sdk/go"
)

keysByKid := map[string]string{activeKid: activePEM, retiredKid: retiredPEM}

result := license.Verify(text, keysByKid, &license.VerifyOptions{
	Fingerprint:    machineID,
	MinimumVersion: "1.5.0",
	StatusList:     statusListText,
})
if !result.Valid {
	return fmt.Errorf("licence rejected: %s", result.Reason)
}
```

Use `license.VerifyWithKey(text, publicKeyPEM, options)` when only one public
key is bundled.

## Error codes

`malformed`, `unsupported_version`, `bad_signature`, `expired`,
`fingerprint_mismatch`, `version_too_old`, `status_list_malformed`,
`status_list_bad_signature`, `status_list_expired`, `workspace_mismatch`,
`revoked`.

## Documentation

See `docs/developer-guide.md` in the repository for the full protocol and
rotation guidance. Licensed under Apache-2.0.
