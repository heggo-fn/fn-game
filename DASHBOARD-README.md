# fn-game — Apex Pharaoh builds and web

- `/` — the old-engine web build the iPhone players use.
- `/dashboard/` — the private player dashboard (installable web app). Open it, sign in with the owner's email, then "Add to Home Screen".
- `/game/` — the same game build with the optional player account, served for phones and used as the payload of the APK.
- `/android/` — a thin WebView shell around `game/index.html`, plus `.github/workflows/android-apk.yml`, which builds a signed APK and attaches it to a release.

## Building the APK

Actions tab -> "Build Apex Pharaoh APK" -> Run workflow. When it finishes, the newest release holds `ApexPharaoh.apk`.

**Signing.** Without secrets the workflow generates a fresh key each run, so each build is signed differently: an APK built later cannot update over an earlier one, you have to uninstall first. For anything he keeps, add a repository secret `APEX_KEY_PASS` (and the keystore itself once a permanent key exists) so the same key is reused. A store release needs one permanent keystore kept safe: losing it means never being able to update the app on Play again.
