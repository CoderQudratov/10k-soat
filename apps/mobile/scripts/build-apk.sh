#!/usr/bin/env bash
set -euo pipefail

for dir in "$HOME/.nvm/versions/node"/v22*/bin; do
  if [[ -d "$dir" ]]; then
    export PATH="$dir:$PATH"
  fi
done
if [[ -d "$HOME/.nvm/versions/node/v20.20.0/bin" ]]; then
  export PATH="$PATH:$HOME/.nvm/versions/node/v20.20.0/bin"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
RELEASE_DIR="${MOBILE_DIR}/release"
mkdir -p "${RELEASE_DIR}"

cd "${MOBILE_DIR}"
echo "Starting EAS Android preview APK build..."
BUILD_JSON="$(eas build --platform android --profile preview --non-interactive --json)"
echo "${BUILD_JSON}" > "${RELEASE_DIR}/last-eas-build.json"

APK_URL="$(node -e '
  const data = JSON.parse(process.argv[1]);
  const item = Array.isArray(data) ? data[0] : data;
  console.log(item?.artifacts?.buildUrl ?? item?.artifacts?.applicationArchiveUrl ?? "");
' "${BUILD_JSON}")"

if [[ -z "${APK_URL}" ]]; then
  echo "Error: Could not find APK URL in EAS build response." >&2
  exit 1
fi

echo "Downloading APK from: ${APK_URL}"
curl -fSL "${APK_URL}" -o "${RELEASE_DIR}/10K-SOAT-android.apk"
ls -lh "${RELEASE_DIR}/10K-SOAT-android.apk"
echo "Done! Install on Android or share: ${APK_URL}"
