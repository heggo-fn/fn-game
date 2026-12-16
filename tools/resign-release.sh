#!/usr/bin/env bash
# Re-sign a published APK release with the permanent Apex Pharaoh key.
#
# Why this exists: the CI job builds fine without the signing secrets, but a throwaway
# key means the next APK cannot install over the last one. This script takes the APK the
# CI just published, drops its signature, re-aligns it and signs it with the permanent
# key, then replaces the release asset under the same name, so the download link always
# installs over the previous version.
#
# Needs: apksigner + zipalign (Android build-tools), the keystore, and its password.
# Usage:
#   KEYSTORE=/path/apex-pharaoh-signing.jks KEY_PASS_FILE=/path/pass.txt \
#   GH_TOKEN=... ./tools/resign-release.sh <release-tag>
# The permanent certificate SHA-256 is
#   5e95545dbd5ea4e05bd3b82948809202dbcb690741f97aea878184f7fe866187
set -euo pipefail
TAG="${1:?usage: resign-release.sh <release-tag>}"
REPO="heggo-fn/fn-game"
ASSET="ApexPharaoh.apk"
EXPECT="5e95545dbd5ea4e05bd3b82948809202dbcb690741f97aea878184f7fe866187"
: "${KEYSTORE:?set KEYSTORE}"
: "${KEY_PASS_FILE:?set KEY_PASS_FILE}"
: "${GH_TOKEN:?set GH_TOKEN}"
ALIAS="${KEY_ALIAS:-apex-pharaoh}"

WORK=$(mktemp -d)
cd "$WORK"
curl -sSL -o in.apk "https://github.com/$REPO/releases/download/$TAG/$ASSET"
cp "$KEY_PASS_FILE" pass2.txt

zip -q -d in.apk "META-INF/*"
zipalign -f -p 4 in.apk aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-key-alias "$ALIAS" \
  --ks-pass "file:$KEY_PASS_FILE" --key-pass "file:pass2.txt" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --out signed.apk aligned.apk

GOT=$(apksigner verify --print-certs signed.apk | sed -n 's/.*SHA-256 digest: //p' | head -1)
[ "$GOT" = "$EXPECT" ] || { echo "refusing to publish: certificate is $GOT"; exit 1; }

# Replace the asset in place so the existing download link keeps working.
# Upload through the numeric release id: the /releases/tags/... upload route answers
# "Multipart form data required" for a raw binary body.
REL_JSON=$(curl -sS -H "Authorization: Bearer $GH_TOKEN" \
  "https://api.github.com/repos/$REPO/releases/tags/$TAG")
REL_ID=$(printf '%s' "$REL_JSON" | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')
ASSET_ID=$(printf '%s' "$REL_JSON" \
  | python3 -c 'import json,sys;ids=[a["id"] for a in json.load(sys.stdin)["assets"] if a["name"]=="'"$ASSET"'"];print(ids[0] if ids else "")')
if [ -n "$ASSET_ID" ]; then
  curl -sS -f -X DELETE -H "Authorization: Bearer $GH_TOKEN" \
    "https://api.github.com/repos/$REPO/releases/assets/$ASSET_ID" > /dev/null
fi
UP=$(curl -sS -w '\n%{http_code}' -X POST -H "Authorization: Bearer $GH_TOKEN" \
  -H "Content-Type: application/vnd.android.package-archive" \
  --data-binary @signed.apk \
  "https://uploads.github.com/repos/$REPO/releases/$REL_ID/assets?name=$ASSET")
CODE=$(printf '%s' "$UP" | tail -1)
[ "$CODE" = "201" ] || { echo "upload failed (HTTP $CODE): $(printf '%s' "$UP" | head -c 300)"; exit 1; }
# Publish only now that the asset carries the permanent signature.
curl -sS -f -X PATCH -H "Authorization: Bearer $GH_TOKEN" -H "Content-Type: application/json" \
  -d '{"draft": false}' "https://api.github.com/repos/$REPO/releases/$REL_ID" > /dev/null
echo "re-signed and published $TAG with the permanent key ($GOT)"
rm -rf "$WORK"
