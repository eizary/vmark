import json
import os
import unittest
from pathlib import Path

from vmark_license import VerifyOptions, verify_license

REPO_ROOT = Path(__file__).resolve().parents[3]
VECTOR_PATH = Path(
    os.environ.get("VMARK_VECTORS", REPO_ROOT / "test-vectors" / "protocol-vectors.json")
)


def load_document():
    with VECTOR_PATH.open(encoding="utf-8") as handle:
        return json.load(handle)


DOCUMENT = load_document()
KEYS = {entry["kid"]: entry["publicKey"] for entry in DOCUMENT["keys"]}
NOW = DOCUMENT["now"]


class ProtocolVectorTests(unittest.TestCase):
    """Runs the shared vectors so every SDK stays wire compatible."""

    def test_every_vector(self):
        vectors = DOCUMENT["licenses"]
        self.assertEqual(16, len(vectors))

        for vector in vectors:
            with self.subTest(vector=vector["name"]):
                options = vector["options"]
                result = verify_license(
                    vector["text"],
                    KEYS,
                    VerifyOptions(
                        fingerprint=options["fingerprint"],
                        minimum_version=options["minimumVersion"],
                        status_list=options["statusList"],
                        now=NOW,
                    ),
                )

                expected = vector["expect"]
                self.assertEqual(expected["valid"], result.valid)
                actual_reason = result.reason.value if result.reason else None
                self.assertEqual(expected["reason"], actual_reason)

                if expected.get("lid"):
                    self.assertIsNotNone(result.payload)
                    self.assertEqual(expected["lid"], result.payload.lid)
                if expected.get("av"):
                    self.assertIsNotNone(result.payload)
                    self.assertEqual(expected["av"], result.payload.av)

    def test_single_public_key(self):
        vector = DOCUMENT["licenses"][0]
        selected = verify_license(vector["text"], KEYS, VerifyOptions(now=NOW))
        self.assertTrue(selected.valid)

        result = verify_license(
            vector["text"], KEYS[selected.payload.kid], VerifyOptions(now=NOW)
        )
        self.assertTrue(result.valid)
        self.assertEqual(selected.payload.lid, result.payload.lid)


if __name__ == "__main__":
    unittest.main()
