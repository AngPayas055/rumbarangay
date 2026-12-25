#!/usr/bin/env bash
set -euo pipefail
aws --version
if ! command -v session-manager-plugin >/dev/null; then
  package=$(mktemp --suffix=.deb)
  trap 'rm -f "$package"' EXIT
  curl --fail --silent --show-error --retry 3 --proto '=https' \
    https://s3.amazonaws.com/session-manager-downloads/plugin/latest/ubuntu_64bit/session-manager-plugin.deb \
    -o "$package"
  sudo dpkg -i "$package"
fi
session-manager-plugin --version
