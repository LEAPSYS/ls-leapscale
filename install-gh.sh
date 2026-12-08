#!/bin/bash
set -euo pipefail

if command -v gh &> /dev/null; then
    echo "GitHub CLI is already installed: $(gh --version | head -n 1)"
    exit 0
fi

echo "Installing GitHub CLI (gh)..."
sudo apt-get update
sudo apt-get install -y wget

sudo mkdir -p -m 755 /etc/apt/keyrings
TMP_KEY=$(mktemp)
trap 'rm -f "$TMP_KEY"' EXIT

wget -qO "$TMP_KEY" https://cli.github.com/packages/githubcli-archive-keyring.gpg
sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg < "$TMP_KEY" > /dev/null
sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
    | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null

sudo apt-get update
sudo apt-get install -y gh

echo "Installed: $(gh --version | head -n 1)"
echo "Run 'gh auth login' to authenticate."
