# NcPulsa Android APK Build Rules

These rules are the source-of-truth for all future NcPulsa Member APK builds.

## Mandatory version source
- Set `versionName` and `versionCode` only in `android-member/app/build.gradle.kts`.
- Never hardcode an APK version in `.github/workflows/android-member-build.yml`, artifact names, shell commands, or verification strings.
- The GitHub Actions workflow must read both values from Gradle at build time.
- The workflow must fail if it cannot find exactly one valid `versionName` and one valid `versionCode`.

## Mandatory APK verification
- Build the existing member app module; do not create a stripped-down replacement app.
- Verify the generated APK with Android build-tools `aapt dump badging`.
- Verify all three values against the Gradle-derived values: application ID `id.ncpulsa.member`, `versionCode`, and `versionName`.
- Stop the workflow on any mismatch. Do not upload an unverified APK.
- Generate the uploaded artifact name from the Gradle-derived version and the commit SHA.

## Required checks before sharing an APK
1. Confirm the GitHub Actions build job succeeded.
2. Confirm the Gradle version-reading step succeeded.
3. Confirm APK package/version verification succeeded.
4. Confirm artifact upload succeeded and inspect its artifact name and size.
5. Share only the artifact produced by that successful run; never reuse an old artifact link as the newest build.

## Change discipline
- For a new app release, update the version values in Gradle and let the workflow derive the rest.
- Keep the package ID `id.ncpulsa.member` unchanged unless the owner explicitly requests a package migration.
- Preserve existing app features, assets, and project structure. Do not change backend/provider/transaction configuration as part of an APK-only task.
- Treat a failed or incomplete workflow as not ready to distribute. Never claim a build is successful until all required checks above pass.
