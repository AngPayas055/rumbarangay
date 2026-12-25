#!/usr/bin/env bash
# Ubuntu x86-64. Verify the GitHub release asset before extraction or sudo.
set -euo pipefail
test "$(uname -sm)" = "Linux x86_64"
umask 077
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
curl --proto '=https' --proto-redir '=https' -fsSL --retry 3 \
  https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-amd64.tar.gz -o age.tar.gz
echo '63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd  age.tar.gz' | sha256sum -c -
tar -xzf age.tar.gz age/age age/age-keygen
for tool in age age-keygen; do
  test "$(age/$tool --version)" = v1.4.0
  sudo install -o root -g root -m 0755 "age/$tool" "/usr/local/bin/$tool"
  cmp "age/$tool" "/usr/local/bin/$tool"
  "/usr/local/bin/$tool" --version
done
