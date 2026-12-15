#!/bin/bash

# -----------------------------
# ls-leapscale Raspberry Pi OS (64-bit ARM64) Fleet Installer
# Installs prebuilt AppImage from GitHub Releases (no git/node/compile on device).
# Future updates are handled automatically via electron-updater.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/LEAPSYS/ls-leapscale/refs/heads/master/setup.sh | bash
#   ./setup.sh --env uat
#   ./setup.sh --version v1.0.2 --base-url https://orbit-uat.leapsys.in
#   GITHUB_TOKEN=<token> ./setup.sh   # required only if repo is private
# -----------------------------

set -euo pipefail

REPO="LEAPSYS/ls-leapscale"
TARGET_ENV="prd"
VERSION="latest"
BASE_URL_OVERRIDE=""
ENABLE_AUTOSTART=true
INSTALL_DIR="/opt/ls-leapscale"
APPIMAGE_DEST="${INSTALL_DIR}/ls-leapscale.AppImage"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --env)
            TARGET_ENV="${2:-prd}"
            shift 2
            ;;
        --version)
            VERSION="${2:-latest}"
            shift 2
            ;;
        --base-url)
            BASE_URL_OVERRIDE="${2:-}"
            shift 2
            ;;
        --no-autostart)
            ENABLE_AUTOSTART=false
            shift
            ;;
        *)
            echo "Unknown option: $1" >&2
            exit 1
            ;;
    esac
done

ARCH=$(uname -m)
if [[ "$ARCH" != "aarch64" && "$ARCH" != "arm64" ]]; then
    echo "ERROR: Unsupported architecture '$ARCH'. This installer targets 64-bit Raspberry Pi OS (aarch64/arm64)." >&2
    exit 1
fi

NEED_CURL=false
NEED_FUSE=false

if ! command -v curl &> /dev/null; then
    NEED_CURL=true
fi

if ! dpkg-query -W -f='${Status}' libfuse2t64 2>/dev/null | grep -q "install ok installed" \
   && ! dpkg-query -W -f='${Status}' libfuse2 2>/dev/null | grep -q "install ok installed"; then
    NEED_FUSE=true
fi

if [[ "$NEED_CURL" == "true" || "$NEED_FUSE" == "true" ]]; then
    echo "Installing missing prerequisites (curl / FUSE runtime)..."
    sudo apt-get update
    if [[ "$NEED_CURL" == "true" ]]; then
        sudo apt-get install -y curl
    fi
    if [[ "$NEED_FUSE" == "true" ]]; then
        if apt-cache show libfuse2t64 &> /dev/null; then
            sudo apt-get install -y libfuse2t64
        elif apt-cache show libfuse2 &> /dev/null; then
            sudo apt-get install -y libfuse2
        fi
    fi
else
    echo "curl and FUSE runtime are already installed."
fi

AUTH_HEADER=()
if [[ -n "${GITHUB_TOKEN:-}" ]]; then
    AUTH_HEADER=(-H "Authorization: Bearer ${GITHUB_TOKEN}")
fi

if [[ "$VERSION" == "latest" ]]; then
    if [[ "$TARGET_ENV" == "uat" ]]; then
        echo "Fetching latest UAT release metadata from ${REPO}..."
        RELEASES_JSON=$(curl -fsSL "${AUTH_HEADER[@]}" "https://api.github.com/repos/${REPO}/releases?per_page=30")
        RELEASE_JSON=$(printf '%s' "$RELEASES_JSON" | python3 -c 'import json,sys; releases=json.load(sys.stdin); match=next((r for r in releases if not r.get("draft") and (r.get("prerelease") or "-uat" in r.get("tag_name",""))), None); print(json.dumps(match)) if match else sys.exit(1)')
    else
        API_URL="https://api.github.com/repos/${REPO}/releases/latest"
        echo "Fetching release metadata from ${REPO} (${VERSION})..."
        RELEASE_JSON=$(curl -fsSL "${AUTH_HEADER[@]}" "$API_URL")
    fi
else
    API_URL="https://api.github.com/repos/${REPO}/releases/tags/${VERSION}"
    echo "Fetching release metadata from ${REPO} (${VERSION})..."
    RELEASE_JSON=$(curl -fsSL "${AUTH_HEADER[@]}" "$API_URL")
fi

APPIMAGE_URL=$(echo "$RELEASE_JSON" | grep -oE 'https://[^"]+-arm64\.AppImage' | head -n 1 || true)
SUMS_URL=$(echo "$RELEASE_JSON" | grep -oE 'https://[^"]+SHA256SUMS\.txt' | head -n 1 || true)

if [[ -z "$APPIMAGE_URL" ]]; then
    echo "ERROR: Could not find an arm64 AppImage asset in release (${VERSION})." >&2
    exit 1
fi

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

APPIMAGE_FILE="${TMP_DIR}/$(basename "$APPIMAGE_URL")"
echo "Downloading $(basename "$APPIMAGE_URL")..."
curl -fL "${AUTH_HEADER[@]}" -o "$APPIMAGE_FILE" "$APPIMAGE_URL"

if [[ -n "$SUMS_URL" ]]; then
    echo "Verifying SHA256 checksum..."
    curl -fsSL "${AUTH_HEADER[@]}" -o "${TMP_DIR}/SHA256SUMS.txt" "$SUMS_URL"
    (cd "$TMP_DIR" && grep "$(basename "$APPIMAGE_URL")" SHA256SUMS.txt | sha256sum -c -)
fi

echo "Installing AppImage to ${APPIMAGE_DEST}..."
sudo mkdir -p "$INSTALL_DIR"
sudo cp "$APPIMAGE_FILE" "$APPIMAGE_DEST"
sudo chmod +x "$APPIMAGE_DEST"
sudo chown -R "${USER}:${USER}" "$INSTALL_DIR"

if [[ -n "$BASE_URL_OVERRIDE" ]]; then
    echo "Writing device BASE_URL override to /etc/ls-leapscale/config.env..."
    sudo mkdir -p /etc/ls-leapscale
    echo "VITE_BASE_URL=${BASE_URL_OVERRIDE}" | sudo tee /etc/ls-leapscale/config.env > /dev/null
fi

if getent group dialout > /dev/null 2>&1; then
    echo "Adding user '${USER}' to 'dialout' group for serial port access..."
    sudo usermod -aG dialout "$USER"
fi

DESKTOP_CONTENT="[Desktop Entry]
Type=Application
Name=ls-leapscale
Exec=${APPIMAGE_DEST}
Categories=Utility;
Terminal=false"

echo "$DESKTOP_CONTENT" | sudo tee /usr/share/applications/ls-leapscale.desktop > /dev/null

if [[ "$ENABLE_AUTOSTART" == "true" ]]; then
    AUTOSTART_DIR="${HOME}/.config/autostart"
    mkdir -p "$AUTOSTART_DIR"
    echo "$DESKTOP_CONTENT" > "${AUTOSTART_DIR}/ls-leapscale.desktop"
    echo "Configured desktop autostart at ${AUTOSTART_DIR}/ls-leapscale.desktop"
fi

echo "Installation complete! Installed at: ${APPIMAGE_DEST}"
echo "Reboot or re-login once if serial port group membership was newly added."
