# NcPulsa Android Version Catalog

Last reconciled: **2026-12-03**  
Application ID: `id.ncpulsa.member`  
**Sole operational baseline: 0.6.2 (125)**  
Current user-reported installed version: **0.6.2 (125)**

 > User decision (2026-12-03): **0.6.2 (125) is the only operational functional baseline.** All earlier versions below are historical archive records only and are not valid starting points for future development. The Gradle file on the exact source branch remains the authority for what that branch builds.

## Current state — 0.6.2 (125) is the required baseline

| Area | Version | Evidence | Status / meaning |
|---|---:|---|---|
| User's currently used APK | **0.6.2 (125)** | User confirmed on 2026-12-03 that this is the current version and its functions are working | `user-reported/currently used`; not proof that this version is merged to `main` |
| Open Android PR #163 | **0.6.2 (125)** | PR head `3a3cc40ed4a643bd57fc6b51e0a08b747ff115af`; Gradle at that SHA declares 0.6.2/125 | PR is open, not merged; do not describe as a main release |
| PR #163 Android Member Build | **0.6.2 (125)** | Workflow run [47077386752](https://github.com/Ro0TN3T/ncpulsa-admin-panel/actions/runs/47077386752), conclusion `success`, head SHA matches PR #163 | CI success; does not establish physical-device testing or merge |
| Latest `main` at reconciliation | **0.6.0 (123)** | Main SHA `dd124171015b531cf82a86c5bb7ae6d994926c1b`; Gradle file at that SHA declares 0.6.0/123 | Source/main mismatch with user's 0.6.2/125; reconcile before next Android build |
| Legacy baseline metadata | **0.5.33 (56)** | `android-member/BASELINE.json`, blob SHA `374758ce2195d8a3dc54916f3d0dcd86befee1aa` | Historical metadata only; not the operational baseline going forward |

## Version records (older versions are archive-only)

| Version | Version code | Source / reference | Status | Notes |
|---|---:|---|---|---|
| 0.5.33 | 56 | Source commit `08c30178f6bb1e5f90bb7e3154f402b6b0961f07`; workflow run 46315571793 | `legacy archive` (old BASELINE.json record) | Retained for audit only; must not be used as a development baseline |
| 0.6.0 | 123 | Main SHA `dd124171015b531cf82a86c5bb7ae6d994926c1b` | `main source observed` | Do not assume it is the APK currently installed by the user |
| 0.6.1 | 124 | Intermediate version described in PR #163 history | `historical/intermediate` | Superseded in the same PR branch by 0.6.2/125; do not reuse |
| 0.6.2 | 125 | PR #163 head SHA `3a3cc40ed4a643bd57fc6b51e0a08b747ff115af` | `CI passed`; `user-reported/currently used` | PR #163 remains open at reconciliation; user reports current app functions are working |

## PR #163 / 0.6.2 evidence

- PR: [#163 – preserve tab state when switching pages](https://github.com/Ro0TN3T/ncpulsa-admin-panel/pull/163)
- Branch: `perf/android-preserve-tab-state-v0.6.1`
- Exact head SHA: `3a3cc40ed4a643bd57fc6b51e0a08b747ff115af`
- Gradle at that SHA: `versionName = "0.6.2"`, `versionCode = 125`
- Android workflow: [run 47077386752](https://github.com/Ro0TN3T/ncpulsa-admin-panel/actions/runs/47077386752), completed successfully
- Release artifact recorded by the successful run: `ncpulsa-member-release-v0.6.2-code125`, artifact ID `15704707962`, size `2,940,563 bytes`, SHA-256 `169920c59cb844830a3cbd9ce9b8ec3a3bd4a8effc927799d96c2a5d6f780b90`
- CI success is not a physical-device test. User reports the currently used 0.6.2 build is functioning.
- PR #163 is not merged as of this reconciliation. Do not call 0.6.2 the `main` release until merge and post-merge source verification.

## Next build rule

**Do not start another Android APK build until the 0.6.2 (125) vs main 0.6.0 (123) discrepancy is resolved.**

Once the exact currently used APK/source is reconciled with `main` and active PRs:
1. Confirm the highest versionCode ever built, shared, or reserved in this catalog and all open PRs.
2. Select a new, unused versionCode strictly higher than that maximum.
3. Update only `android-member/app/build.gradle.kts` for the Android version.
4. Build from a fresh branch based on the latest `main` SHA, unless the user explicitly asks to continue a named PR.
5. Verify APK package, versionName, versionCode, signing, source SHA, workflow run, artifact ID/name, size, and checksum.
6. Add a catalog entry with evidence and status. Do not update `BASELINE.json` until the user approves the verified APK as the new baseline.

The next version must **not** be guessed from this document if newer builds or reserved versionCodes appear in GitHub. Recheck the live repository and workflow records first. The functional baseline remains 0.6.2 (125); the next distributed update is at least 0.6.3 (126), subject to checking for any higher reserved code.

## Catalog update template

For each future build, append or update a row with:

- VersionName / VersionCode:
- Application ID:
- Branch and PR:
- Source SHA:
- Workflow run ID / URL / conclusion:
- Artifact ID / name / size:
- APK package/version metadata verification:
- Signing verification:
- SHA-256:
- Device/emulator tested (exact models and Android versions):
- User confirmation:
- Main merge SHA (if merged):
- Baseline approval (yes/no; approval date):


## User decision: single active baseline

As of 2026-12-03, the user explicitly requires **0.6.2 (125)** to be the first and only operational baseline. Versions before it are not needed for future build decisions; retain their records solely for audit/history. Preserve all working features from 0.6.2. The next app update must be newer than 0.6.2 and use a globally unused versionCode of at least 126. This decision does not itself merge PR #163 or change `android-member/BASELINE.json`; those repository operations require their own verified workflow and approval.
