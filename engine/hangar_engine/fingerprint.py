"""Which engine code is in this checkout.

The engine keeps running when Hangar is updated, on the code it started with, and a newer Hangar then asks it for
things it does not have. Hangar compares the code a running engine reports with the files on disk and has an idle
engine stop, so a fresh one starts on the new code. src/lib/engine-code.ts computes the same value: change both
together.
"""
import hashlib
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent


def files():
    found = [ENGINE / "main.py", *(p for p in (ENGINE / "hangar_engine").rglob("*.py") if "__pycache__" not in p.parts)]
    return sorted((p for p in found if p.is_file()), key=lambda p: p.relative_to(ENGINE).as_posix())


def code():
    digest = hashlib.sha1()
    for path in files():
        digest.update(path.relative_to(ENGINE).as_posix().encode("utf-8") + b"\0" + path.read_bytes() + b"\0")
    return digest.hexdigest()[:16]
