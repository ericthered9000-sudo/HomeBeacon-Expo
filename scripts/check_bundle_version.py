#!/usr/bin/env python3
"""tessa-021 F3 acceptance check: the AAB's JS bundle must embed app.json's version.

Usage: python3 scripts/check_bundle_version.py <path-to-aab>
Exits 0 only if base/assets/index.android.bundle contains the expo version string.
"""
import json
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check_bundle_version.py <aab>")
        return 2
    aab = sys.argv[1]
    with open(os.path.join(ROOT, "app.json")) as f:
        expected = json.load(f)["expo"]["version"]
    with zipfile.ZipFile(aab) as z:
        bundle = z.read("base/assets/index.android.bundle").decode("utf-8", "ignore")
    occurrences = len(re.findall(re.escape(expected), bundle))
    status = "OK" if occurrences > 0 else "MISSING"
    print(f"expected={expected} occurrences={occurrences} status={status} aab={os.path.basename(aab)}")
    return 0 if occurrences > 0 else 1

if __name__ == "__main__":
    sys.exit(main())
