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

## Responsive UI standards for every Android release
- Treat phones with compact widths, different pixel densities, and larger Android font scales as supported layouts—not as exceptions.
- Use adaptive width constraints; avoid fixed-width controls and text layouts that clip or overlap on narrow screens.
- All interactive controls must have at least a 48dp touch target. Prefer 56dp minimum height for primary actions such as Beli, Batal, Lanjut, Konfirmasi, and deposit actions.
- Make the whole visible control clickable, not only its text or icon. Keep adequate spacing between adjacent actions to reduce accidental taps.
- On narrow screens or larger system font scales, stack side-by-side actions vertically when needed. Do not shrink text below a comfortable readable size just to force a row layout.
- Support system font scaling. Use wrapping or adaptive layout for long labels; do not truncate essential transaction, price, customer, or status information.
- Apply these rules consistently to home, product/category screens, purchase confirmation, deposits, postpaid/PLN, games, e-wallets, history, profile, and dialogs.
- Before merging UI changes, run the Android build and APK metadata verification. Review changed screens at a compact width (around 320–360dp) and with enlarged font scale (at least 1.2x) using emulator/device testing when available.
- CI success proves the code compiled and APK metadata matched; it does not prove visual compatibility on every physical phone. Record any device/emulator coverage honestly and do not claim universal device testing unless it was actually performed.

## Release and version discipline
- Every user-visible Android release must increment versionCode and set the intended versionName in android-member/app/build.gradle.kts before building.
- Do not reuse an old APK or artifact after source changes. The release artifact must come from the successful workflow run for the exact merged commit (or explicitly identified tested PR commit).
- After merging a PR, verify the main branch commit and the post-merge build run before describing the update as released. Keep source changes and APK artifact links traceable to their commit SHA and workflow run.
- Never merge an unbuilt Android change merely because the PR is ready; wait for the APK build, version read, package/version verification, and upload steps to succeed.