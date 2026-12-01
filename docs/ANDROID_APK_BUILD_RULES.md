# NcPulsa Android APK Build Rules

These rules are the source-of-truth for all future NcPulsa Member APK builds. Follow them for every Android change, not only release tasks.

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
- For every code change, inspect the actual diff, run the relevant tests/build, and verify the resulting main-branch commit. Do not report work as completed based only on a PR being created or merged.

## Android icon and asset standards
- Keep the NcPulsa visual identity consistent with the app's blue/teal palette. Use the established theme colors (including teal `#17A2B8`) rather than introducing unrelated icon colors.
- Use Android Vector Drawable XML for standalone Android icons wherever possible. This includes launcher/adaptive icon foreground artwork, notification icons, navigation icons, category/menu icons, and action/status icons.
- Do not add PNG/JPG/WebP files for icons that can be represented cleanly as vector paths. Avoid duplicate raster and vector versions of the same icon.
- Use XML resources in `res/drawable` or `res/drawable-anydpi` as appropriate; use adaptive icon XML resources for launcher icons where supported. Ensure foreground/background and monochrome variants are valid for the relevant Android launcher versions.
- Replace icon references consistently throughout the app and remove obsolete icon resources only after confirming there are no remaining references.
- Inventory and audit every icon location before declaring the migration complete: launcher, notification, bottom navigation, home shortcuts, category tiles, product/provider marks, buttons, dialogs, history/status indicators, and profile/settings.
- Jetpack Compose icons drawn with vector paths are also resolution-independent, but when the explicit project requirement is XML resources, prefer referencing the shared Vector Drawable XML resources rather than creating a second independent icon set in Compose.
- Do not convert photographic, branded provider artwork, or complex illustrations into crude XML paths if that damages their appearance. Keep those as optimized WebP only when they are genuine illustrations/images rather than UI icons, and document the exception.
- After changing icons, check light/dark surfaces, tint behavior, sizing, alignment, accessibility descriptions, and rendering on different densities. Confirm no icon is clipped or invisible.
- Do not claim “all icons converted to XML” until the full icon inventory has been checked and remaining exceptions are documented.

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


## Main-branch source and future change workflow
- Before every Android task, read `NC_PULSA_BUILD_RULES.md`, this document, and `android-member/BASELINE.json`.
- Start each new task from the latest `main` commit. Do not reuse an old feature branch or PR for a new request unless the user explicitly asks to continue it.
- Inspect the current main commit, Gradle version values, baseline record, and relevant workflow state before editing. Never guess the current version or source revision.
- Keep each requested change scoped and review the complete diff before merging. Do not combine Android, backend, D1, provider, or production configuration changes unless separately requested.
- A successful PR build is required but does not itself authorize a merge. Merge only after the user explicitly asks for it or clearly approves it.
- Before merge, require relevant CI checks to pass, including APK build and metadata verification, backend checks where applicable, dependency audit, and baseline guard.
- After merge, verify the new main commit and post-merge workflow. Do not claim the change is on main until that verification is complete.
- Use the newly merged main as the only starting source for subsequent work. Never base a new update on an old APK, stale artifact, or outdated branch.
- Update `android-member/BASELINE.json` only after the user approves the new APK as the release baseline; preserve traceability to its exact commit and workflow artifact.


## Purchase confirmation action buttons
- On the prepaid purchase confirmation screen, BATAL and BELI must have equal visual width and equal height, with clear spacing and at least a 56dp touch height (70dp preferred for the prepaid confirmation actions).
- Keep BATAL on the left and BELI on the right in one horizontal row on every supported phone width; never stack these two actions vertically. Give both buttons equal width and height. Adapt label font size and internal horizontal padding to the available half-width and system font scale so both labels remain on one line. If a device has an exceptionally narrow usable width, preserve the horizontal layout and the 70dp touch height rather than moving either action to a second row.
- Apply Android navigation-bar insets once at the full-screen dialog/container level. Do not apply the same navigation-bar inset again to the sheet/content, which can double the gap and reduce usable space.
- Keep both actions fully visible and reachable above the system navigation area. Preserve their original callbacks and purchase/deposit enablement logic when adjusting layout.
- Validate compact widths (320–360dp), normal widths, and larger font scales in emulator/device testing when available. CI compilation alone is not proof of device touchability.
