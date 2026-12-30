package license

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

type vectorDocument struct {
	Now  int64 `json:"now"`
	Keys []struct {
		Kid       string `json:"kid"`
		PublicKey string `json:"publicKey"`
	} `json:"keys"`
	Licenses []struct {
		Name    string `json:"name"`
		Text    string `json:"text"`
		Options struct {
			Fingerprint    *string `json:"fingerprint"`
			MinimumVersion *string `json:"minimumVersion"`
			StatusList     *string `json:"statusList"`
		} `json:"options"`
		Expect struct {
			Valid  bool    `json:"valid"`
			Reason *string `json:"reason"`
			Lid    *string `json:"lid"`
			Av     *string `json:"av"`
		} `json:"expect"`
	} `json:"licenses"`
}

func loadVectors(t *testing.T) vectorDocument {
	t.Helper()

	path := os.Getenv("VMARK_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "test-vectors", "protocol-vectors.json")
	}

	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read vectors: %v", err)
	}

	var document vectorDocument
	if err := json.Unmarshal(data, &document); err != nil {
		t.Fatalf("parse vectors: %v", err)
	}
	return document
}

func keysFor(document vectorDocument) map[string]string {
	keys := make(map[string]string, len(document.Keys))
	for _, entry := range document.Keys {
		keys[entry.Kid] = entry.PublicKey
	}
	return keys
}

func TestProtocolVectors(t *testing.T) {
	document := loadVectors(t)
	keys := keysFor(document)

	if len(document.Licenses) != 16 {
		t.Fatalf("expected 16 vectors, got %d", len(document.Licenses))
	}

	for _, vector := range document.Licenses {
		vector := vector
		t.Run(vector.Name, func(t *testing.T) {
			options := &VerifyOptions{Now: document.Now}
			if vector.Options.Fingerprint != nil {
				options.Fingerprint = *vector.Options.Fingerprint
			}
			if vector.Options.MinimumVersion != nil {
				options.MinimumVersion = *vector.Options.MinimumVersion
			}
			if vector.Options.StatusList != nil {
				options.StatusList = *vector.Options.StatusList
			}

			result := Verify(vector.Text, keys, options)
			if result.Valid != vector.Expect.Valid {
				t.Fatalf("valid = %v, want %v (reason %q)", result.Valid, vector.Expect.Valid, result.Reason)
			}

			reason := string(result.Reason)
			expectedReason := ""
			if vector.Expect.Reason != nil {
				expectedReason = *vector.Expect.Reason
			}
			if reason != expectedReason {
				t.Fatalf("reason = %q, want %q", reason, expectedReason)
			}

			if vector.Expect.Lid != nil {
				if result.Payload == nil || result.Payload.Lid != *vector.Expect.Lid {
					t.Fatalf("lid = %v, want %q", result.Payload, *vector.Expect.Lid)
				}
			}

			if vector.Expect.Av != nil {
				if result.Payload == nil || result.Payload.Av == nil || *result.Payload.Av != *vector.Expect.Av {
					t.Fatalf("av mismatch for %s", vector.Name)
				}
			}
		})
	}
}

func TestSinglePublicKey(t *testing.T) {
	document := loadVectors(t)
	keys := keysFor(document)
	vector := document.Licenses[0]

	selected := Verify(vector.Text, keys, &VerifyOptions{Now: document.Now})
	if !selected.Valid || selected.Payload == nil {
		t.Fatalf("expected valid licence, got %q", selected.Reason)
	}

	result := VerifyWithKey(vector.Text, keys[selected.Payload.Kid], &VerifyOptions{Now: document.Now})
	if !result.Valid || result.Payload == nil {
		t.Fatalf("single key verification failed: %q", result.Reason)
	}
	if result.Payload.Lid != selected.Payload.Lid {
		t.Fatalf("lid = %q, want %q", result.Payload.Lid, selected.Payload.Lid)
	}
}
