#!/usr/bin/env python3
"""Guard NcPulsa Android package/version against the approved baseline."""
import json
import re
import subprocess
import sys
from pathlib import Path

BASELINE_PATH = Path("android-member/BASELINE.json")
GRADLE_PATH = Path("android-member/app/build.gradle.kts")

def fail(message: str) -> None:
    print(f"::error::{message}")
    raise SystemExit(1)

if not BASELINE_PATH.is_file() or not GRADLE_PATH.is_file():
    fail("Baseline JSON atau app/build.gradle.kts tidak ditemukan.")

baseline = json.loads(BASELINE_PATH.read_text(encoding="utf-8"))
gradle = GRADLE_PATH.read_text(encoding="utf-8")

def extract(pattern: str, label: str, source: str = gradle) -> str:
    match = re.search(pattern, source)
    if not match:
        fail(f"Tidak dapat membaca {label}.")
    return match.group(1)

package_name = extract(r'applicationId\s*=\s*"([^"]+)"', "applicationId")
version_name = extract(r'versionName\s*=\s*"([^"]+)"', "versionName")
version_code = int(extract(r'versionCode\s*=\s*(\d+)', "versionCode"))

if package_name != baseline["package_name"]:
    fail(f"Package berubah: {package_name}; harus tetap {baseline['package_name']}.")

base_ref = "origin/" + __import__("os").environ.get("GITHUB_BASE_REF", "main")
subprocess.run(["git", "fetch", "origin", base_ref.split("/", 1)[1]], check=True)
changed = subprocess.check_output(
    ["git", "diff", "--name-only", f"{base_ref}...HEAD"], text=True
).splitlines()
gradle_changed = str(GRADLE_PATH) in changed

baseline_code = int(baseline["version_code"])
if gradle_changed and version_code <= baseline_code:
    fail(f"versionCode harus lebih besar dari baseline {baseline_code}; ditemukan {version_code}.")
if not gradle_changed and version_code < baseline_code:
    fail(f"versionCode {version_code} lebih rendah dari baseline {baseline_code}.")

def version_tuple(value: str):
    try:
        return tuple(int(part) for part in value.split("."))
    except ValueError:
        fail(f"Format versionName tidak valid: {value}")

baseline_name = baseline["version_name"]
if gradle_changed and version_tuple(version_name) <= version_tuple(baseline_name):
    fail(f"versionName harus lebih baru dari baseline {baseline_name}; ditemukan {version_name}.")
if not gradle_changed and version_tuple(version_name) < version_tuple(baseline_name):
    fail(f"versionName {version_name} lebih lama dari baseline {baseline_name}.")

print(f"Baseline guard OK: package={package_name}, versionName={version_name}, versionCode={version_code}")
print("Perubahan Gradle:", "ya (versi wajib naik)" if gradle_changed else "tidak")
