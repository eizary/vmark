"""Offline licence verification with no server round trip.

Licences use the ``VM-LIC-1.<payload>.<signature>`` envelope and revocation
lists use ``VM-LSL-1.<payload>.<signature>``. Signatures are Ed25519 over the
ASCII text of the prefix and payload segment.
"""

from __future__ import annotations

import base64
import json
import re
import time
from dataclasses import dataclass
from enum import Enum
from typing import Any, Mapping, Optional

from cryptography.hazmat.primitives.serialization import load_pem_public_key

LICENSE_PREFIX = "VM-LIC-1"
STATUS_LIST_PREFIX = "VM-LSL-1"
LICENSE_VERSION = 1
STATUS_LIST_VERSION = 1

_FINGERPRINT_STRIP = re.compile(r"[^0-9a-z]")


class FailureReason(str, Enum):
    """Stable machine readable codes shared by every VMark SDK."""

    MALFORMED = "malformed"
    UNSUPPORTED_VERSION = "unsupported_version"
    BAD_SIGNATURE = "bad_signature"
    EXPIRED = "expired"
    FINGERPRINT_MISMATCH = "fingerprint_mismatch"
    VERSION_TOO_OLD = "version_too_old"
    STATUS_LIST_MALFORMED = "status_list_malformed"
    STATUS_LIST_BAD_SIGNATURE = "status_list_bad_signature"
    STATUS_LIST_EXPIRED = "status_list_expired"
    WORKSPACE_MISMATCH = "workspace_mismatch"
    REVOKED = "revoked"


@dataclass(frozen=True)
class LicensePayload:
    """Decoded licence payload. Only trust it after a successful verification."""

    version: int
    lid: str
    tid: str
    pid: Optional[str]
    features: tuple[str, ...]
    seats: int
    iat: int
    exp: int
    fp: Optional[str]
    kid: str
    av: Optional[str]


@dataclass(frozen=True)
class VerificationResult:
    valid: bool
    reason: Optional[FailureReason]
    payload: Optional[LicensePayload]


@dataclass(frozen=True)
class VerifyOptions:
    """Optional checks applied after the signature is verified."""

    fingerprint: Optional[str] = None
    minimum_version: Optional[str] = None
    status_list: Optional[str] = None
    now: Optional[int] = None


def verify_license(
    license_text: str,
    public_keys: "str | Mapping[str, str]",
    options: Optional[VerifyOptions] = None,
) -> VerificationResult:
    """Verify a licence.

    ``public_keys`` is either a single PEM string or a mapping of ``kid`` to PEM
    so retired signing keys keep working during rotation.
    """

    verify_options = options or VerifyOptions()
    if isinstance(public_keys, str):
        return _verify(license_text, {}, public_keys, verify_options)
    return _verify(license_text, public_keys or {}, None, verify_options)


def _verify(
    license_text: str,
    keys_by_kid: Mapping[str, str],
    single_key_pem: Optional[str],
    options: VerifyOptions,
) -> VerificationResult:
    if not isinstance(license_text, str):
        return _invalid(FailureReason.MALFORMED, None)

    parts = license_text.strip().split(".")
    if len(parts) != 3 or parts[0] != LICENSE_PREFIX:
        return _invalid(FailureReason.MALFORMED, None)

    try:
        raw = json.loads(_decode_base64url(parts[1]).decode("utf-8"))
        payload = _parse_payload(raw)
    except (ValueError, TypeError, UnicodeDecodeError):
        return _invalid(FailureReason.MALFORMED, None)

    if payload.version != LICENSE_VERSION:
        return _invalid(FailureReason.UNSUPPORTED_VERSION, payload)

    pem = single_key_pem or keys_by_kid.get(payload.kid)
    if not _verify_signature(f"{parts[0]}.{parts[1]}", parts[2], pem):
        return _invalid(FailureReason.BAD_SIGNATURE, payload)

    now = options.now if options.now is not None else int(time.time())
    if payload.exp <= now:
        return _invalid(FailureReason.EXPIRED, payload)

    if (
        payload.fp is not None
        and options.fingerprint is not None
        and _normalize_fingerprint(payload.fp) != _normalize_fingerprint(options.fingerprint)
    ):
        return _invalid(FailureReason.FINGERPRINT_MISMATCH, payload)

    if (
        payload.av is not None
        and options.minimum_version is not None
        and _compare_versions(payload.av, options.minimum_version) < 0
    ):
        return _invalid(FailureReason.VERSION_TOO_OLD, payload)

    if options.status_list is not None:
        failure = _check_status_list(
            options.status_list, payload, keys_by_kid, single_key_pem, now
        )
        if failure is not None:
            return failure

    return VerificationResult(True, None, payload)


def _check_status_list(
    status_list_text: str,
    license_payload: LicensePayload,
    keys_by_kid: Mapping[str, str],
    single_key_pem: Optional[str],
    now: int,
) -> Optional[VerificationResult]:
    parts = status_list_text.strip().split(".")
    if len(parts) != 3 or parts[0] != STATUS_LIST_PREFIX:
        return _invalid(FailureReason.STATUS_LIST_MALFORMED, license_payload)

    try:
        raw = json.loads(_decode_base64url(parts[1]).decode("utf-8"))
        if not isinstance(raw, dict):
            raise ValueError("payload must be an object")
        version = _require_int(raw.get("v"))
        kid = _require_str(raw.get("kid"))
        tid = _require_str(raw.get("tid"))
        exp = _require_int(raw.get("exp"))
        revoked = raw.get("rev")
        if not isinstance(revoked, list):
            raise ValueError("rev must be an array")
    except (ValueError, TypeError, UnicodeDecodeError):
        return _invalid(FailureReason.STATUS_LIST_MALFORMED, license_payload)

    if version != STATUS_LIST_VERSION:
        return _invalid(FailureReason.STATUS_LIST_MALFORMED, license_payload)

    pem = single_key_pem or keys_by_kid.get(kid)
    if not _verify_signature(f"{parts[0]}.{parts[1]}", parts[2], pem):
        return _invalid(FailureReason.STATUS_LIST_BAD_SIGNATURE, license_payload)
    if exp <= now:
        return _invalid(FailureReason.STATUS_LIST_EXPIRED, license_payload)
    if license_payload.tid != tid:
        return _invalid(FailureReason.WORKSPACE_MISMATCH, license_payload)

    for entry in revoked:
        if not isinstance(entry, dict) or not isinstance(entry.get("lid"), str):
            return _invalid(FailureReason.STATUS_LIST_MALFORMED, license_payload)
        if entry["lid"] == license_payload.lid:
            return _invalid(FailureReason.REVOKED, license_payload)

    return None


def _parse_payload(raw: Any) -> LicensePayload:
    if not isinstance(raw, dict):
        raise ValueError("payload must be an object")

    features = raw.get("features")
    if not isinstance(features, list) or any(not isinstance(item, str) for item in features):
        raise ValueError("features must be a string array")

    return LicensePayload(
        version=_require_int(raw.get("v")),
        lid=_require_str(raw.get("lid")),
        tid=_require_str(raw.get("tid")),
        pid=_optional_str(raw.get("pid")),
        features=tuple(features),
        seats=_require_int(raw.get("seats")),
        iat=_require_int(raw.get("iat")),
        exp=_require_int(raw.get("exp")),
        fp=_optional_str(raw.get("fp")),
        kid=_require_str(raw.get("kid")),
        av=_optional_str(raw.get("av")),
    )


def _require_int(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("expected integer")
    return value


def _require_str(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("expected string")
    return value


def _optional_str(value: Any) -> Optional[str]:
    if value is None:
        return None
    return _require_str(value)


def _decode_base64url(segment: str) -> bytes:
    return base64.urlsafe_b64decode(segment + "=" * (-len(segment) % 4))


def _verify_signature(signed: str, signature_segment: str, pem: Optional[str]) -> bool:
    if not pem:
        return False
    try:
        verifier = load_pem_public_key(pem.encode("utf-8"))
        verifier.verify(_decode_base64url(signature_segment), signed.encode("ascii"))
        return True
    except Exception:
        return False


def _normalize_fingerprint(value: str) -> str:
    return _FINGERPRINT_STRIP.sub("", value.strip().lower())


def _compare_versions(left: str, right: str) -> int:
    a = left.split(".")
    b = right.split(".")
    for position in range(max(len(a), len(b))):
        x = _parse_segment(a[position] if position < len(a) else "0")
        y = _parse_segment(b[position] if position < len(b) else "0")
        if x != y:
            return 1 if x > y else -1
    return 0


def _parse_segment(value: str) -> int:
    try:
        return int(value)
    except ValueError:
        return 0


def _invalid(reason: FailureReason, payload: Optional[LicensePayload]) -> VerificationResult:
    return VerificationResult(False, reason, payload)
