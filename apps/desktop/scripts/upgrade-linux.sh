#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RELEASE_DIR="$(cd "${SCRIPT_DIR}/../release" && pwd)"

DEB_FILE="$(ls -t "${RELEASE_DIR}"/10K-SOAT-*-linux-amd64.deb 2>/dev/null | head -n 1 || true)"

if [[ -z "${DEB_FILE}" ]]; then
  echo "Error: No 10K-SOAT-*-linux-amd64.deb found in ${RELEASE_DIR}" >&2
  echo "Run: pnpm --filter @10k-soat/desktop dist:linux" >&2
  exit 1
fi

echo "Installing ${DEB_FILE}..."
sudo dpkg -i "${DEB_FILE}" || sudo apt-get install -f -y

# Remove user-space override launcher once system .deb is upgraded
USER_DESKTOP="${HOME}/.local/share/applications/10k-soat.desktop"
if [[ -f "${USER_DESKTOP}" ]]; then
  echo "Removing user-space launcher override: ${USER_DESKTOP}"
  rm -f "${USER_DESKTOP}"
fi

# Refresh icon and desktop caches
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  sudo gtk-update-icon-cache -f /usr/share/icons/hicolor 2>/dev/null || true
fi
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${HOME}/.local/share/applications" 2>/dev/null || true
  sudo update-desktop-database /usr/share/applications 2>/dev/null || true
fi

echo "Done! 10K SOAT Desktop has been upgraded."
