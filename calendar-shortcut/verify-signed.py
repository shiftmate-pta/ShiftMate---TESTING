"""Verify a signed Shortcut against the generated TEST workflow with python-aea 1.1.0."""
from datetime import datetime, timedelta, timezone
import hashlib
import plistlib
from pathlib import Path
import runpy
import struct
import sys

import aea
from cryptography import x509
from cryptography.hazmat.primitives import serialization


def verify(signed, expected):
    root_hash = "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179"
    profile, size = struct.unpack_from("<II", signed, 4)
    if signed[:4] != b"AEA1" or profile != 0 or not 0 < size < len(signed) - 12:
        raise ValueError("Unexpected Apple archive envelope")
    chain = plistlib.loads(signed[12:12 + size])["SigningCertificateChain"]
    if len(chain) != 3 or hashlib.sha256(chain[2]).hexdigest() != root_hash:
        raise ValueError("Unexpected Apple signing root")
    leaf, intermediate, root = map(x509.load_der_x509_certificate, chain)
    leaf.verify_directly_issued_by(intermediate)
    intermediate.verify_directly_issued_by(root)
    now = datetime.now(timezone.utc)
    for cert in (leaf, intermediate, root):
        if not cert.not_valid_before_utc <= now + timedelta(minutes=10) or now > cert.not_valid_after_utc:
            raise ValueError("Apple signing certificate is outside its validity period")
    key = leaf.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    archive = aea.decode(signed, signature_pub=key)
    directory_end = struct.unpack_from("<H", archive, 4)[0]
    if archive[:4] != b"AA01" or archive[directory_end:directory_end + 4] != b"AA01":
        raise ValueError("Unexpected Apple Archive header")
    contents = directory_end + struct.unpack_from("<H", archive, directory_end + 4)[0]
    header = archive[directory_end:contents]
    if b"PATP\x0e\x00Shortcut.wflow" not in header or header[-6:-2] != b"DATA":
        raise ValueError("Archive does not contain the expected Shortcut workflow entry")
    if struct.unpack_from("<H", header, len(header) - 2)[0] != len(archive) - contents:
        raise ValueError("Archive contains an unexpected payload or trailing data")
    actual = plistlib.loads(archive[contents:])
    compare = runpy.run_path(str(Path(__file__).with_name("compare-workflow.py")))["compare_workflow"]
    compare(expected, actual)
    return hashlib.sha256(signed).hexdigest(), len(actual["WFWorkflowActions"])


if __name__ == "__main__":
    signed = Path(sys.argv[1]).read_bytes()
    expected = plistlib.loads(Path(sys.argv[2]).read_bytes())
    digest, action_count = verify(signed, expected)
    print(f"Verified Apple signature and {action_count} exact actions. SHA-256: {digest}")
