// Package license verifies VMark licences and signed revocation lists offline.
//
// Licences use the VM-LIC-1.<payload>.<signature> envelope, revocation lists
// use VM-LSL-1.<payload>.<signature>. Signatures are Ed25519 over the ASCII
// text of the prefix and payload segment.
package license

import (
	"crypto/ed25519"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"strconv"
	"strings"
	"time"
)

const (
	licensePrefix     = "VM-LIC-1"
	statusListPrefix  = "VM-LSL-1"
	licenseVersion    = 1
	statusListVersion = 1
)

// FailureReason is a stable machine readable code shared by every VMark SDK.
type FailureReason string

const (
	Malformed              FailureReason = "malformed"
	UnsupportedVersion     FailureReason = "unsupported_version"
	BadSignature           FailureReason = "bad_signature"
	Expired                FailureReason = "expired"
	FingerprintMismatch    FailureReason = "fingerprint_mismatch"
	VersionTooOld          FailureReason = "version_too_old"
	StatusListMalformed    FailureReason = "status_list_malformed"
	StatusListBadSignature FailureReason = "status_list_bad_signature"
	StatusListExpired      FailureReason = "status_list_expired"
	WorkspaceMismatch      FailureReason = "workspace_mismatch"
	Revoked                FailureReason = "revoked"
)

// Payload is the decoded licence payload. Only trust it after verification.
type Payload struct {
	Version  int
	Lid      string
	Tid      string
	Pid      *string
	Features []string
	Seats    int64
	Iat      int64
	Exp      int64
	Fp       *string
	Kid      string
	Av       *string
}

// Result is the outcome of a licence check. Reason is empty when Valid is true.
type Result struct {
	Valid   bool
	Reason  FailureReason
	Payload *Payload
}

// VerifyOptions holds optional checks applied after the signature is verified.
type VerifyOptions struct {
	Fingerprint    string
	MinimumVersion string
	StatusList     string
	Now            int64 // Unix seconds; zero uses the system clock.
}

// Verify selects the public key by the signed kid, which supports rotation.
func Verify(text string, publicKeysByKid map[string]string, options *VerifyOptions) Result {
	return verify(text, publicKeysByKid, "", options)
}

// VerifyWithKey verifies with one public key, regardless of the kid.
func VerifyWithKey(text, publicKeyPEM string, options *VerifyOptions) Result {
	return verify(text, nil, publicKeyPEM, options)
}

func verify(text string, keysByKid map[string]string, singleKeyPEM string, options *VerifyOptions) Result {
	if options == nil {
		options = &VerifyOptions{}
	}

	parts := strings.Split(strings.TrimSpace(text), ".")
	if len(parts) != 3 || parts[0] != licensePrefix {
		return Result{Reason: Malformed}
	}

	raw, err := decodeSegment(parts[1])
	if err != nil {
		return Result{Reason: Malformed}
	}

	var parsed payloadJSON
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return Result{Reason: Malformed}
	}

	payload, err := parsed.toPayload()
	if err != nil {
		return Result{Reason: Malformed}
	}

	if payload.Version != licenseVersion {
		return Result{Reason: UnsupportedVersion, Payload: payload}
	}

	publicKeyPEM := singleKeyPEM
	if publicKeyPEM == "" {
		publicKeyPEM = keysByKid[payload.Kid]
	}
	if !verifySignature(parts[0]+"."+parts[1], parts[2], publicKeyPEM) {
		return Result{Reason: BadSignature, Payload: payload}
	}

	now := options.Now
	if now == 0 {
		now = time.Now().Unix()
	}
	if payload.Exp <= now {
		return Result{Reason: Expired, Payload: payload}
	}

	if payload.Fp != nil && options.Fingerprint != "" &&
		normalizeFingerprint(*payload.Fp) != normalizeFingerprint(options.Fingerprint) {
		return Result{Reason: FingerprintMismatch, Payload: payload}
	}

	if payload.Av != nil && options.MinimumVersion != "" &&
		compareVersions(*payload.Av, options.MinimumVersion) < 0 {
		return Result{Reason: VersionTooOld, Payload: payload}
	}

	if options.StatusList != "" {
		if failure := checkStatusList(options.StatusList, payload, keysByKid, singleKeyPEM, now); failure != nil {
			return *failure
		}
	}

	return Result{Valid: true, Payload: payload}
}

func checkStatusList(
	text string,
	licence *Payload,
	keysByKid map[string]string,
	singleKeyPEM string,
	now int64,
) *Result {
	parts := strings.Split(strings.TrimSpace(text), ".")
	if len(parts) != 3 || parts[0] != statusListPrefix {
		return &Result{Reason: StatusListMalformed, Payload: licence}
	}

	raw, err := decodeSegment(parts[1])
	if err != nil {
		return &Result{Reason: StatusListMalformed, Payload: licence}
	}

	var parsed statusListJSON
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return &Result{Reason: StatusListMalformed, Payload: licence}
	}
	if parsed.V == nil || parsed.Kid == nil || parsed.Tid == nil ||
		parsed.Exp == nil || parsed.Rev == nil {
		return &Result{Reason: StatusListMalformed, Payload: licence}
	}
	if *parsed.V != statusListVersion {
		return &Result{Reason: StatusListMalformed, Payload: licence}
	}

	publicKeyPEM := singleKeyPEM
	if publicKeyPEM == "" {
		publicKeyPEM = keysByKid[*parsed.Kid]
	}
	if !verifySignature(parts[0]+"."+parts[1], parts[2], publicKeyPEM) {
		return &Result{Reason: StatusListBadSignature, Payload: licence}
	}
	if *parsed.Exp <= now {
		return &Result{Reason: StatusListExpired, Payload: licence}
	}
	if licence.Tid != *parsed.Tid {
		return &Result{Reason: WorkspaceMismatch, Payload: licence}
	}

	for _, entry := range *parsed.Rev {
		if entry.Lid == nil {
			return &Result{Reason: StatusListMalformed, Payload: licence}
		}
		if *entry.Lid == licence.Lid {
			return &Result{Reason: Revoked, Payload: licence}
		}
	}

	return nil
}

type payloadJSON struct {
	V        *int      `json:"v"`
	Lid      *string   `json:"lid"`
	Tid      *string   `json:"tid"`
	Pid      *string   `json:"pid"`
	Features *[]string `json:"features"`
	Seats    *int64    `json:"seats"`
	Iat      *int64    `json:"iat"`
	Exp      *int64    `json:"exp"`
	Fp       *string   `json:"fp"`
	Kid      *string   `json:"kid"`
	Av       *string   `json:"av"`
}

func (p payloadJSON) toPayload() (*Payload, error) {
	if p.V == nil || p.Lid == nil || p.Tid == nil || p.Features == nil ||
		p.Seats == nil || p.Iat == nil || p.Exp == nil || p.Kid == nil {
		return nil, errors.New("missing licence field")
	}
	return &Payload{
		Version:  *p.V,
		Lid:      *p.Lid,
		Tid:      *p.Tid,
		Pid:      p.Pid,
		Features: *p.Features,
		Seats:    *p.Seats,
		Iat:      *p.Iat,
		Exp:      *p.Exp,
		Fp:       p.Fp,
		Kid:      *p.Kid,
		Av:       p.Av,
	}, nil
}

type statusListJSON struct {
	V   *int    `json:"v"`
	Kid *string `json:"kid"`
	Tid *string `json:"tid"`
	Exp *int64  `json:"exp"`
	Rev *[]struct {
		Lid *string `json:"lid"`
	} `json:"rev"`
}

func verifySignature(signed, signatureSegment, publicKeyPEM string) bool {
	if publicKeyPEM == "" {
		return false
	}

	signature, err := decodeSegment(signatureSegment)
	if err != nil {
		return false
	}

	block, _ := pem.Decode([]byte(publicKeyPEM))
	if block == nil {
		return false
	}

	parsed, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return false
	}

	key, ok := parsed.(ed25519.PublicKey)
	if !ok {
		return false
	}

	return ed25519.Verify(key, []byte(signed), signature)
}

func decodeSegment(segment string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(strings.TrimRight(segment, "="))
}

func normalizeFingerprint(value string) string {
	var builder strings.Builder
	for _, current := range strings.ToLower(strings.TrimSpace(value)) {
		if (current >= '0' && current <= '9') || (current >= 'a' && current <= 'z') {
			builder.WriteRune(current)
		}
	}
	return builder.String()
}

func compareVersions(left, right string) int {
	a := strings.Split(left, ".")
	b := strings.Split(right, ".")
	length := len(a)
	if len(b) > length {
		length = len(b)
	}

	for position := 0; position < length; position++ {
		var x, y int64
		if position < len(a) {
			x = parseSegment(a[position])
		}
		if position < len(b) {
			y = parseSegment(b[position])
		}
		if x != y {
			if x > y {
				return 1
			}
			return -1
		}
	}

	return 0
}

func parseSegment(value string) int64 {
	parsed, err := strconv.ParseInt(value, 10, 64)
	if err != nil {
		return 0
	}
	return parsed
}
