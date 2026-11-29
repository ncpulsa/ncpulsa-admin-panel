#!/usr/bin/env python3
"""Guard NcPulsa Android package/version against the approved baseline."""
import json
import re
import subprocess
import os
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

def extract(pattern: str, label: str) -> str:
    match = re.search(pattern, gradle)
    if not match:
        fail(f"Tidak dapat membaca {label}.")
    return match.group(1)

package_name = extract(r'applicationId\s*=\s*"([^"]+)"', "applicationId")
if package_name != baseline["package_name"]:
    fail(f"Package berubah: {package_name}; harus tetap {baseline['package_name']}.")

base_branch = os.environ.get("GITHUB_BASE_REF", "main")
subprocess.run(["git", "fetch", "origin", base_branch], check=True)
changed = subprocess.check_output(
    ["git", "diff", "--name-only", f"origin/{base_branch}...HEAD"], text=True
).splitlines()

if str(GRADLE_PATH) not in changed:
    print("Baseline guard OK: package tetap. File versi Gradle tidak diubah; pemeriksaan kenaikan versi dilewati.")
    raise SystemExit(0)

version_name = extract(r'versionName\s*=\s*"([^"]+)"', "versionName")
version_code = int(extract(r'versionCode\s*=\s*(\d+)', "versionCode"))
baseline_code = int(baseline["version_code"])
baseline_name = baseline["version_name"]

def version_tuple(value: str):
    try:
        return tuple(int(part) for part in value.split("."))
    except ValueError:
        fail(f"Format versionName tidak valid: {value}")

if version_code < baseline_code:
    fail(f"versionCode tidak boleh di bawah baseline {baseline_code}; ditemukan {version_code}.")

if version_code == baseline_code:
    if version_name != baseline_name:
        fail(f"Untuk sinkronisasi baseline, versionName harus tepat {baseline_name}; ditemukan {version_name}.")
    print(f"Baseline guard OK: source disinkronkan tepat ke baseline {version_name} (code {version_code}).")
    raise SystemExit(0)

if version_tuple(version_name) <= version_tuple(baseline_name):
    fail(f"versionName harus lebih baru dari baseline {baseline_name}; ditemukan {version_name}.")

print(f"Baseline guard OK: package={package_name}, versionName={version_name}, versionCode={version_code}")
