#!/bin/bash

# -----------------------------
# Build ls-leapscale ARM64 AppImage on a Raspberry Pi and upload to GitHub Releases.
#
# Usage:
#   ./release-pi.sh --env prd --bump patch
#   ./release-pi.sh --env uat --bump none
#
# Requirements on the builder Pi:
#   - git, node/npm (v20+), gh CLI (authenticated via `gh auth login`) OR GITHUB_TOKEN env var
# -----------------------------

set -euo pipefail

REPO="LEAPSYS/ls-leapscale"
TARGET_ENV="prd"
BUMP="none"
PRERELEASE=false
BASE_URL_OVERRIDE=""

while [[ $# -gt 0 ]]; do
    case "$1" in
        --env)
            TARGET_ENV="${2:-prd}"
            shift 2
            ;;
        --bump)
            BUMP="${2:-none}"
            shift 2
            ;;
        --base-url)
            BASE_URL_OVERRIDE="${2:-}"
            shift 2
            ;;
        *)
            echo "Unknown option: $1" >&2
            exit 1
            ;;
    esac
done

ARCH=$(uname -m)
if [[ "$ARCH" != "aarch64" && "$ARCH" != "arm64" ]]; then
    echo "ERROR: Expected arm64/aarch64 Raspberry Pi OS, got '$ARCH'." >&2
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ -n "$BASE_URL_OVERRIDE" ]]; then
    BASE_URL="$BASE_URL_OVERRIDE"
elif [[ "$TARGET_ENV" == "uat" ]]; then
    BASE_URL="https://orbit-uat.leapsys.in"
    PRERELEASE=true
else
    BASE_URL="https://orbit-prd.leapsys.in"
fi

if [[ "$BUMP" != "none" ]]; then
    if [[ "$TARGET_ENV" == "uat" ]]; then
        CURRENT_VERSION=$(node -p "require('./package.json').version")
        if [[ "$BUMP" == "patch" ]]; then
            if [[ "$CURRENT_VERSION" == *"-uat."* ]]; then
                NEXT_VERSION=$(npm version prerelease --preid=uat --no-git-tag-version | tr -d 'v')
            else
                NEXT_VERSION=$(npm version prepatch --preid=uat --no-git-tag-version | tr -d 'v')
            fi
        elif [[ "$BUMP" == "minor" ]]; then
            NEXT_VERSION=$(npm version preminor --preid=uat --no-git-tag-version | tr -d 'v')
        else
            NEXT_VERSION=$(npm version premajor --preid=uat --no-git-tag-version | tr -d 'v')
        fi
    else
        NEXT_VERSION=$(npm version "$BUMP" --no-git-tag-version | tr -d 'v')
    fi
    git add package.json package-lock.json
    git commit -m "chore: release v${NEXT_VERSION}"
    git tag "v${NEXT_VERSION}"
    git push origin HEAD
    git push origin "v${NEXT_VERSION}"
    TAG="v${NEXT_VERSION}"
else
    VERSION=$(node -p "require('./package.json').version")
    TAG="v${VERSION}"
    if ! git rev-parse "$TAG" >/dev/null 2>&1; then
        git tag "$TAG"
        git push origin "$TAG"
    fi
fi

printf "VITE_BASE_URL=%s\nVITE_APP_ENV=%s\n" "${BASE_URL}" "${TARGET_ENV}" > .env
echo "Building ${TAG} for ${TARGET_ENV} (${BASE_URL})..."

rm -rf dist
npm ci
if [[ "$TARGET_ENV" == "uat" ]]; then
    npm run build && npx electron-builder --linux AppImage --arm64 -c.publish.channel=uat
else
    npm run build:linux:arm64
fi

cd dist
shopt -s nullglob
SUM_TARGETS=( *.AppImage *-linux*.yml )
sha256sum "${SUM_TARGETS[@]}" > SHA256SUMS.txt
cat SHA256SUMS.txt
cd "$SCRIPT_DIR"

ASSETS=( dist/*.AppImage dist/*-linux*.yml dist/SHA256SUMS.txt )
shopt -u nullglob

if command -v gh &> /dev/null; then
    echo "Uploading release assets via GitHub CLI..."
    GH_FLAGS=(--title "ls-leapscale ${TAG} (${TARGET_ENV})" --notes "Raspberry Pi ARM64 AppImage release (${TARGET_ENV})")
    if [[ "$PRERELEASE" == "true" ]]; then
        GH_FLAGS+=(--prerelease)
    fi
    if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
        gh release upload "$TAG" "${ASSETS[@]}" --repo "$REPO" --clobber
    else
        gh release create "$TAG" "${ASSETS[@]}" --repo "$REPO" "${GH_FLAGS[@]}"
    fi
else
    if [[ -z "${GITHUB_TOKEN:-}" ]]; then
        echo "ERROR: Install 'gh' CLI ('gh auth login') or export GITHUB_TOKEN to upload release assets." >&2
        exit 1
    fi
    echo "Uploading release assets via GitHub REST API..."
    RELEASE_RESP=$(curl -fsSL -X POST \
        -H "Authorization: Bearer ${GITHUB_TOKEN}" \
        -H "Accept: application/vnd.github+json" \
        "https://api.github.com/repos/${REPO}/releases" \
        -d "{\"tag_name\":\"${TAG}\",\"name\":\"ls-leapscale ${TAG}\",\"prerelease\":${PRERELEASE}}" \
        || curl -fsSL -H "Authorization: Bearer ${GITHUB_TOKEN}" "https://api.github.com/repos/${REPO}/releases/tags/${TAG}")

    UPLOAD_URL=$(echo "$RELEASE_RESP" | grep -oE 'https://uploads\.github\.com/repos/[^"]+/assets' | head -n 1)
    if [[ -z "$UPLOAD_URL" ]]; then
        echo "ERROR: Failed to obtain GitHub release upload URL." >&2
        exit 1
    fi

    for FILE in "${ASSETS[@]}"; do
        NAME=$(basename "$FILE")
        echo "Uploading ${NAME}..."
        curl -fsSL -X POST \
            -H "Authorization: Bearer ${GITHUB_TOKEN}" \
            -H "Content-Type: application/octet-stream" \
            --data-binary "@${FILE}" \
            "${UPLOAD_URL}?name=${NAME}" > /dev/null
    done
fi

echo "Release ${TAG} published successfully!"
