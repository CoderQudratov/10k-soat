#!/usr/bin/env bash
set -euo pipefail

# Always prefer Node 22+ for Expo SDK 58 (metro-core uses Promise.withResolvers)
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
ROOT_DIR="$(cd "${MOBILE_DIR}/../.." && pwd)"

# Ensure shared workspace packages are built before Metro resolves them
cd "${ROOT_DIR}"
pnpm --filter "@10k-soat/mobile^..." --if-present run build

export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://10k-soat-api.vercel.app/api/v1}"
export BROWSER=none

# Avoid interactive port conflict prompt (e.g., if another Expo app uses 8081)
EXTRA_ARGS=()
HAS_PORT=false
for arg in "$@"; do
  if [[ "$arg" == "--port" || "$arg" == --port=* ]]; then
    HAS_PORT=true
  fi
done
if [[ "$HAS_PORT" == "false" ]] && ss -tln 2>/dev/null | grep -q ':8081 '; then
  echo "Port 8081 is busy — starting 10K SOAT Expo on port 8082"
  EXTRA_ARGS+=(--port 8082)
fi

cd "${MOBILE_DIR}"
exec npx expo start "${EXTRA_ARGS[@]}" "$@"
