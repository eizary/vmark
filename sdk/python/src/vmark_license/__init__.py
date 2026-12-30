"""Offline verifier for VMark licences and signed revocation lists."""

from .verifier import (
    FailureReason,
    LicensePayload,
    VerificationResult,
    VerifyOptions,
    verify_license,
)

__all__ = [
    "FailureReason",
    "LicensePayload",
    "VerificationResult",
    "VerifyOptions",
    "verify_license",
]

__version__ = "0.1.0"
