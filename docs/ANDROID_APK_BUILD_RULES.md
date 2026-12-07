# NcPulsa Android APK Build Rules

These rules are mandatory for every NcPulsa Member Android change and release.

## 1. Source of truth: latest main vs approved APK baseline
- Always start new work from the latest `main` branch SHA. Inspect the current main SHA before creating a work branch.
- `android-member/BASELINE.json` is release metadata for the last user-approved APK. It is **not** the source checkout target and must never cause new work to be based on an old source commit.
- Before editing, inspect the latest main, working branches/PRs, baseline metadata, Gradle version, build workflow, and relevant CI state.
- Create a fresh branch from latest main for each new task. Do not reuse a stale PR/experiment branch unless the user explicitly asks to continue that exact PR.
- Never reuse an old APK or artifact after any source change.

## 2. Mandatory version source and monotonic versioning
- Set `versionName` and `versionCode` only in `android-member/app/build.gradle.kts`.
- Every distributed Android build must use a versionCode higher than the highest previously released/shared build. Never decrease or reuse a versionCode.
- Keep versionName consistent with the intended release.
- Never hardcode the APK version in workflow YAML, artifact names, shell commands, or verification strings.
- The workflow must read exactly one valid versionName and versionCode from Gradle and fail if either value is missing, duplicated, or invalid.
- Artifact names and verification must use the Gradle-derived version and the exact source commit SHA.

## 3. Mandatory pre-build workflow
1. Read `NC_PULSA_BUILD_RULES.md`, this document, and `android-member/BASELINE.json`.
2. Inspect latest main SHA, baseline release metadata, Gradle version values, workflow configuration, open PRs/branches relevant to the task, and CI state.
3. Create a new task branch from latest main. Never start from an old APK, baseline source commit, or stale branch.
4. Make only the requested change; preserve existing app features, assets, package ID, and project structure.
5. Review the complete diff and ensure unrelated files/configuration have not changed.
6. Run the official Android build workflow and all required checks.
7. Open a PR to main. Confirm checks and APK artifact correspond to the exact PR head SHA.
8. Merge only with explicit user approval. After merge, verify the main SHA and the post-merge build when a main-triggered workflow is configured.
9. Share an APK only after successful build, metadata verification, and artifact upload/inspection.

## 4. Mandatory APK build and metadata verification
- Build the existing full member app module; do not create a stripped-down replacement application.
- Verify the generated APK with Android build-tools `aapt dump badging`.
- Verify all three values against Gradle-derived values: application ID `id.ncpulsa.member`, versionCode, and versionName.
- Stop the workflow on any mismatch. Never upload an unverified APK.
- Generate artifact name from Gradle-derived version and exact commit SHA.
- Confirm build job, Gradle version-reading step, APK package/version verification, and artifact upload all succeeded.
- Inspect the actual artifact name and size. Confirm its workflow run and source SHA match the code being reported.
- A running, failed, missing, or incomplete workflow/artifact means the APK is not ready. Never substitute an older artifact link.
- Report versionName, versionCode, source SHA, workflow run URL, artifact name, and verification status accurately.

## 5. Baseline management
- Do not update `android-member/BASELINE.json` merely because CI passed or a PR was merged.
- Update baseline only after a new APK has been built, package/version metadata and artifact have been verified, and the user explicitly approves that APK as the new baseline.
- Record package ID, versionName, versionCode, source commit, workflow run ID/URL, artifact ID/name, and checksum when available.
- Update baseline through a reviewable Git commit; preserve history and never erase the previous baseline trail.

## 6. Scope and safety
- Keep package ID `id.ncpulsa.member` unchanged unless the owner explicitly requests a package migration.
- Preserve all existing app features, assets, and project structure. Do not silently simplify or replace the complete app.
- Do not change backend, API, D1/database, provider, transaction, secrets, or production deployment configuration as part of an APK-only task without separate explicit authorization.
- Do not run real transactions, database migrations, or production deployments without explicit instructions.
- Never merge only because a PR exists or a build passed; wait for all required checks and explicit user approval.
- If a build fails, investigate and fix the cause, then rerun checks. Never distribute a failed build.

## 7. Android icon and asset standards
- Keep the NcPulsa visual identity consistent with the app's blue/teal palette. Use established theme colors, including teal `#17A2B8`, rather than unrelated icon colors.
- Use Android Vector Drawable XML for standalone Android icons wherever possible, including launcher/adaptive icon foreground artwork, notification, navigation, category/menu, and action/status icons.
- Do not add PNG/JPG/WebP files for icons that can be represented cleanly as vector paths. Avoid duplicate raster and vector versions of the same icon.
- Use XML resources in `res/drawable` or `res/drawable-anydpi` as appropriate; use adaptive icon XML resources for launcher icons where supported. Ensure foreground/background and monochrome variants are valid for relevant launcher versions.
- Replace icon references consistently and remove obsolete resources only after confirming there are no remaining references.
- Inventory every icon location before declaring migration complete: launcher, notification, bottom navigation, home shortcuts, category tiles, product/provider marks, buttons, dialogs, history/status indicators, and profile/settings.
- Jetpack Compose vector paths are resolution-independent, but when the project requirement is shared XML resources, prefer referencing shared Vector Drawable XML resources rather than creating a second independent icon set in Compose.
- Do not convert photographic, branded provider artwork, or complex illustrations into crude XML paths if that damages appearance. Keep genuine image/illustration exceptions optimized and document them.
- After icon changes, check light/dark surfaces, tint, sizing, alignment, accessibility descriptions, and rendering at different densities.
- Do not claim all icons are XML until the full inventory is checked and exceptions are documented.

## 8. Responsive UI and device validation
- Treat compact widths, different pixel densities, and larger Android font scales as supported layouts.
- Use adaptive width constraints; avoid fixed-width controls and layouts that clip or overlap on narrow screens.
- All interactive controls must have at least a 48dp touch target. Prefer 56dp minimum height for primary actions such as Beli, Batal, Lanjut, Konfirmasi, and deposit actions.
- Make the whole visible control clickable, not only its text or icon. Keep adequate spacing between adjacent actions.
- For the prepaid purchase confirmation sheet, keep BATAL and BELI side-by-side in one horizontal row on compact screens too. Both actions use equal weighted widths, 60dp height, and 18dp horizontal spacing. Do not stack these two actions vertically or allow either to fall below the visible sheet footer.
- Support system font scaling. Wrap/adapt long labels; do not truncate essential transaction, price, customer, or status information.
- Apply these rules to home, product/category screens, purchase confirmation, deposits, postpaid/PLN, games, e-wallets, history, profile, and dialogs.
- Before merging UI changes, review changed screens at compact width (around 320–360dp) and enlarged font scale (at least 1.2x) using emulator/device testing when available.
- CI success proves compilation and configured checks only. It does not prove visual compatibility on every physical phone. Record actual device/emulator coverage and never claim universal testing unless performed.
- On the prepaid purchase confirmation sheet, BATAL and BELI must remain side-by-side in one row with equal weighted widths, exactly 60dp height, and exactly 18dp horizontal spacing.
- The bottom edge of the buttons must sit exactly 18dp above the Android system navigation area. Apply `navigationBarsPadding()` once to the outer dialog/sheet container and use 18dp bottom content padding; do not add duplicate inner navigation insets.
- Do not switch these actions to a vertical stack based only on screen width or font scale without explicit user approval. Preserve readable labels and touchability on compact screens.
- For this screen, verify the implementation uses one `Row`, `Arrangement.spacedBy(18.dp)`, both buttons with `weight(1f).height(60.dp)`, and 18dp bottom content padding. Test gesture and 3-button navigation modes on emulator/device when available.

## 9. Release traceability
- Every user-visible Android release must increment versionCode and set intended versionName in Gradle before building.
- The release APK must come from the successful workflow run for the exact merged commit, or from an explicitly identified tested PR commit if it is clearly labeled as such.
- After merge, verify the main branch commit and relevant post-merge build before claiming main is updated/released.
- Keep source SHA, workflow run, artifact name/ID, and APK metadata traceable in release reporting.


## 10. PLN token inquiry presentation
- Render successful PLN customer inquiry details inline below the meter/customer-number input and Check button on the same screen. Never use a popup, dialog, bottom sheet, or separate overlay for this result.
- Keep the meter/customer number only in its input field. Do not repeat it in a "No. Pengisian" detail row.
- Show the verified customer name inline, left-aligned, followed by tariff/power information (for example, `R1 / 900 VA`).
- Inquiry failures must be shown inline, and stale customer details must be cleared whenever the destination changes.
- Preserve the existing product selection and purchase confirmation flow. Do not change provider routing or transaction behavior for a UI-only inquiry presentation change.


## 11. System status bar color behavior

- The status-bar background MUST always use NcPulsa Teal `#17A2B8` on every supported Android version (Android 6/API 23 through the latest), in both light and dark system themes.
- Never replace the status-bar background with wallpaper-derived, system-neutral, or Android dynamic colors.
- On the teal background, request light status-bar icons for adequate contrast.
- Third-party apps cannot freely tint system-drawn battery, Wi-Fi, or signal glyphs. Android System UI draws them; keep the teal background and request light icon appearance.
- Apply this consistently across all NcPulsa screens/Activities and validate edge-to-edge behavior on Android 15+.


## 12. Responsive purchase-detail sheet height (latest approved layout behavior)

- Keep purchase detail as a white bottom sheet that rises from the bottom and can be dismissed by Cancel or drag-down.
- **Do not set a fixed minimum height** (including 560dp) and do not force the sheet to full-screen. Let the sheet wrap its detail content whenever it fits in the available screen space.
- Calculate the maximum height from available screen height after accounting for the status-bar inset, retain a 16dp safety gap below the status bar, and cap the sheet at 760dp.
- Use `BoxWithConstraints` and `WindowInsets.statusBars` for adaptive bounds. Use `.heightIn(max = sheetMaxHeight)` without a minimum height.
- Let the detail area wrap content; make it scroll only when it exceeds available space. The latest implementation pattern uses `.weight(1f, fill = false)` for the detail area.
- Keep the BATAL/BELI footer fixed at the bottom and outside the scroll area. Buttons remain side-by-side with equal weights, 60dp height, 18dp horizontal spacing, and 18dp bottom content padding.
- Apply `navigationBarsPadding()` once on the outer sheet/dialog container so buttons stay above Android system navigation. Do not duplicate navigation insets inside.
- Do not change purchase actions, business rules, or provider/transaction routing as part of layout changes.
- Validate 320–360dp widths, at least 1.2x font scale, and gesture/3-button navigation modes on emulators/devices when available. Never claim universal device testing without performing it.

**Historical source note:** inline Pulsa/Paket Data products and the earlier compact adaptive confirmation sheet were merged to `main` in Gradle version `0.5.50 (73)`. The current PR branch updates the purchase-sheet actions and system bars in Gradle `0.5.51 (74)`. Do not update the approved APK baseline until the user explicitly approves a verified APK.


## 13. Pulsa and Data Package product selection (inline)

- On Pulsa and Data Package categories, the user enters the destination number first.
- Once the number is valid and its operator is detected, render the matching products directly on the same screen below the number input/actions.
- Do not open a popup, dialog, or bottom sheet for the product list. Do not add a "Continue to choose product" step/button.
- Show only products belonging to the detected operator. When the number changes or operator detection is invalid/pending, do not leave products from the previous operator visible.
- Selecting a product may still open the existing purchase confirmation sheet/dialog. This rule removes the product-picker popup, not the purchase confirmation.
- Preserve existing product ordering and transaction rules; do not modify provider/API/backend routing for this UI-only behavior.
- Test valid and invalid numbers, operator changes, loading, empty product results, and compact screens. Ensure the product list does not obscure the destination input or navigation actions.

**Current PR source implementation:** Gradle `0.5.51 (74)` on `fix/android-system-bars-teal-v0.5.51`; verify the actual `main` SHA/version after merge.

## 14. Android system bars: status and navigation areas
- Both Android system-bar background strips (status bar and navigation bar) must use NcPulsa teal `#17A2B8`, including Android 15+ edge-to-edge enforcement.
- Request light system icons for the clock, Wi-Fi, signal, battery, and navigation controls on the teal background. Android draws these glyphs; the app selects light/dark appearance and cannot freely tint each system glyph.
- Use edge-to-edge consistently: draw the teal background behind system bars and place app content inside the safe area using status-bar and navigation-bar insets.
- Apply system-bar insets exactly once at the Activity root. Do not add a second `navigationBarsPadding()` to the Activity bottom navigation when the root already consumes that inset.
- Separate dialog windows/bottom sheets must manage their own insets exactly once; keep action footers above the system navigation area.
- Prevent headers, app navigation, and BATAL/BELI actions from being obscured. Test gesture and 3-button navigation when emulator/device access is available.
- Preserve NcPulsa brand teal `#17A2B8`; do not replace it with another brand's color.


## Google sign-in and keyboard-safe authentication

- Keep username/password login and registration available; Google sign-in is an additional option on both modes.
- Authenticate Google through Firebase Authentication, send only the Firebase ID token to the NcPulsa API, and have the API validate it with Firebase Identity Toolkit before issuing a NcPulsa member session.
- Link an existing member only by an exact Firebase-verified email. Never trust client-supplied email/UID or silently create duplicate accounts.
- Configure the Firebase Google provider, Android SHA-1/SHA-256 fingerprints, and OAuth Web Client ID in Firebase Console. Set the server-side `FIREBASE_WEB_API_KEY` Worker variable; do not commit tokens or private credentials.
- Auth forms must scroll and apply IME/keyboard insets so focused inputs and submit actions remain reachable while typing. Prefer top alignment on compact screens instead of vertically centering a tall form behind the keyboard.
- Validate compact widths and enlarged font scales; CI compilation does not prove physical-device keyboard behavior.


## 15. PLN token/SN thermal receipt rendering

- Print the PLN prepaid token/SN in a large, bold, high-contrast typeface that is readable on thermal paper.
- Keep the token on one line whenever it fits the available printable width.
- If it does not fit, wrap automatically to a maximum of two lines. Never allow three or more lines.
- Wrap only at safe digit-group boundaries; preserve every digit and the exact original token value and order. Never truncate, omit, reorder, or mutate token digits.
- Short tokens must not be forced onto a second line. Choose the largest practical bold size that fits the printable width while respecting the two-line maximum.
- Preview and physical print layout must follow the same rules. Other receipt fields must remain visible and must not overlap the enlarged token.
- Test short and long token samples and supported paper widths. Record actual printer/device tests; do not claim physical printer validation when only preview or CI was checked.
- Receipt presentation changes must not alter provider data, transaction state, or token value.

## 16. Machine-enforced release gates and manual evidence

- The release workflow must fail closed if mandatory policy files are missing, Gradle version declarations are missing/duplicated/invalid, package metadata differs, version is not above the approved baseline, prior GitHub releases, and retained release artifacts, source PR is absent/not targeting main, or any required check (source CI or equivalent builder-side rerun) is pending/failed.
- Require the source PR to be open and target main for a PR-source release. All required checks must pass for the exact source SHA. If source-account Actions cannot run because of quota/limits, the ncpulsa builder must execute equivalent checks itself: Android build/signature verification, backend typecheck/tests, dependency security audit, and Android baseline guard. No check may be skipped or assumed successful.
- Run available unit tests and lint before the signed release build. Verify APK package, versionName, versionCode, signature, certificate identity, file size, and SHA-256.
- Artifact names must include Gradle-derived version and exact source SHA. Never overwrite an existing release tag; stop if the tag already exists.
- A policy document being printed in logs is not policy enforcement. Every machine-verifiable rule must have an executable gate that fails the workflow when violated.
- Device-only visual checks (compact width, enlarged font, gesture/3-button navigation, keyboard, thermal printer output) must be recorded separately as tested or not tested. CI must not mark them passed without evidence.
- Upload artifacts only after all automated gates pass. Never provide an APK from a failed, partial, stale, or mismatched run.
- Keep approved baseline metadata separate from the release version history. The workflow must not update the approved baseline automatically.

- The current source workflows define the required baseline: Android Member Build (including backend typecheck and tests), Android Baseline Guard, and Dependency Security Audit. When source-account Actions are unavailable, the release builder must reproduce these checks on the exact PR head SHA before creating the signed APK.


## 17. Member Terms & Conditions and registration consent

- Keep a dedicated, scrollable **Syarat dan Ketentuan** page accessible from Profil/Akun.
- Preserve all eight expandable sections and correct Android Back behavior back to Profile.
- During registration, show an explicit consent checkbox and a direct link to read the terms without discarding entered form data.
- Disable the Daftar action until consent is checked. Reset consent when switching between Daftar and Login; existing login must not require renewed consent.
- Verify the Profile menu, terms page, registration link, and registration submit guard in source before release. Device-level usability remains unverified until actually tested.


## 18. Catalog loading and Home navigation performance

- Any `produceState` pipeline that prepares product groups, visible products, or product cards must assign its computed result to `value`. A completed computation must never leave a loading sentinel (`null`) behind.
- Loading indicators must end on success, empty results, and handled failures. Show a useful error or empty state instead of an indefinite spinner.
- Keep HomeScreen composed while the member navigates to Profile, History, Referral, or support pages so catalog and scroll state are not discarded on every tab switch.
- Keep heavy catalog filtering/sorting/formatting on a background dispatcher. Keep root navigation transitions short and avoid unnecessary full-screen recomposition.
- Validate that products appear in Pulsa, Data, PLN, and postpaid flows and that returning from Profile preserves the already-loaded catalog. Device-level performance still requires real-device testing.


## 19. PLN token thermal print width

- Print the PLN token in **bold, double-height, and double-width** mode so it uses the available paper width, not merely a taller normal-width font.
- Center the token using the printer alignment command and remove normal-receipt indentation before printing token digits.
- For 58 mm (32-column) paper, limit each double-width token line to 16 printable characters; for 80 mm (48-column) paper, limit it to 24 characters.
- Wrap longer tokens only at digit-group boundaries, to no more than two lines, preserving every digit and its order.
- Reset printer size, bold, and alignment after each token line so all other receipt content keeps its normal formatting.
- Test physical 58 mm and 80 mm printers when available. Do not claim physical validation without an actual print test.


## 20. Automatic 20-digit PLN token line split
- A 20-digit PLN token must automatically print as exactly 12 digits on line one and the remaining 8 digits on line two.
- Preserve hyphens (`-`) as separators between four-digit groups. For a 20-digit token, print three groups (12 digits) on line one and two groups (8 digits) on line two, for example `1234-5678-9012` then `3456-7890`. Do not remove or alter digits or the hyphens within groups. Center both lines, use large bold text, and keep each line within the supported paper width.
- Preserve all 20 digits and their order. The receipt preview and thermal printer output must use the same line split.
- Other token lengths must wrap automatically into no more than two lines without dropping digits. Verify on preview and a physical printer before claiming printer-test success.


## 21. Receipt preview paper proportions
- In the Android receipt preview, render the paper narrower and taller-looking rather than stretching it across the screen.
- Cap the visual preview width at 300 dp and center it horizontally; let height continue to follow receipt content length.
- This is a preview-only presentation change and must not alter physical printer paper width, Bluetooth print sizing, receipt content, or PLN token wrapping.
- Check the centered preview on both compact and larger phone screens for clipping and readability.


## 22. Persisted Bluetooth printer and automatic reconnection
- Persist the last selected Bluetooth printer address and paper profile locally. Do not require printer selection again on every preview or print attempt.
- When the receipt preview opens, reconnect automatically to the saved printer when Bluetooth and permissions are available.
- Before every print operation, verify the connection and reconnect automatically if the socket has been lost. Show a clear actionable message when Bluetooth is disabled, permission is missing, or the printer is unavailable.
- The explicit Disconnect action may clear the saved printer only when the user chooses it. Selecting another printer replaces the saved address.
- Reconnection logic must not change the already-approved physical ESC/POS receipt formatting or sizing. Test preview close/reopen, Bluetooth off/on, and repeat printing; record device evidence honestly.

## 23. Narrow receipt preview presentation
- Cap the visual receipt preview width at 300 dp and center it horizontally with balanced internal padding.
- Adjust preview typography and spacing so the paper does not look bloated while keeping every field and token readable and unclipped.
- This is preview-only. Do not change physical paper width, Bluetooth print formatting, ESC/POS commands, token wrapping, or token digit order.
- Verify compact and larger phone screens; mark device visual testing as not performed when no device evidence exists.


## 24. Paper-width-aware receipt preview
- Apply the Compose `widthIn` constraint before `fillMaxWidth`; the reverse order can force the preview to the parent's full minimum width and defeat the intended cap.
- Use a centered visual maximum of approximately 220 dp for 58 mm (32-column) paper and 280 dp for 80 mm (48-column) paper. Receipt height remains content-driven.
- Preview-only: do not change physical printer width, ESC/POS commands, receipt formatting, token wrapping, or digit order.
- Check token fit and text readability on both profiles. Do not claim real-device or physical-printer validation without evidence.

- Scale the 58 mm preview token font to fit the narrower paper container without clipping; this is preview-only and must not change physical printer token font commands.


## 25. PLN token input scanner (offline, non-Google)
- The Token PLN Scan action must use the on-device ZXing scanner, not Google ML Kit, Google Code Scanner, or a Google Play services barcode-scanning API.
- Support common linear barcode formats (including Code 128) and standard QR Code in the same scanner. Do not assume every PLN card uses Code 128 without physical sample verification.
- Normalize the scanned payload to digits only, validate the supported PLN customer-number length, and populate the existing destination input. Clear stale inquiry details when a new number is scanned.
- Keep camera permission limited to the scan feature; do not request location permission. Canceling a scan must leave the current input unchanged.
- Remove scanner-only Google ML Kit/Code Scanner dependencies and ML Kit manifest metadata. Firebase Authentication, Firebase Messaging, and Google Sign-In are separate existing features and must remain unchanged.
- Test Code 128, QR Code, invalid payload, cancellation, and permission denial. CI compilation is not proof that a physical PLN card barcode is readable; do not claim device validation without an actual scan.
