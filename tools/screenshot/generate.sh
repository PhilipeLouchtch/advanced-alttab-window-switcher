#!/usr/bin/env bash
# Regenerates the README screenshot of the multi-row switcher
# (screenshots/screenshot-grid.png) from the extension code in this repository.
#
# Runs a headless GNOME Shell with the Ubuntu session in a Docker container,
# opens a set of GNOME app windows, presses Alt+Tab and takes a screenshot.
# Requires Docker; no GPU or display is needed.
#
# Usage: tools/screenshot/generate.sh [output.png]
#
# Behind an HTTPS-only proxy, set HTTPS_PROXY, and EXTRA_CA_CERT to the path
# of the proxy's CA certificate if it intercepts TLS.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
out=${1:-$repo/screenshots/screenshot-grid.png}
image=aatws-screenshot:ubuntu-26.10
container=aatws-screenshot-$$

context=$(mktemp -d)
cleanup() {
    docker rm -f "$container" > /dev/null 2>&1 || true
    rm -rf "$context"
}
trap cleanup EXIT

cp "$here/Dockerfile" "$context/"
mkdir "$context/certs"
if [ -n "${EXTRA_CA_CERT:-}" ]; then
    cp "$EXTRA_CA_CERT" "$context/certs/extra.crt"
fi

echo "Building $image..."
build_args=()
if [ -n "${HTTPS_PROXY:-}" ]; then
    build_args+=(--network host --build-arg "HTTPS_PROXY=$HTTPS_PROXY")
fi
docker build -q "${build_args[@]}" -t "$image" "$context" > /dev/null

echo "Starting GNOME Shell..."
docker run -d --name "$container" \
    -v "$repo:/ext-src:ro" -v "$here/container:/opt/aatws:ro" \
    "$image" sleep infinity > /dev/null
docker exec "$container" /opt/aatws/start.sh

echo "Opening windows..."
docker exec -u demo "$container" /opt/aatws/apps.sh

echo "Taking the screenshot..."
docker exec -u demo "$container" /opt/aatws/capture.sh /tmp/screenshot.png > /dev/null
docker cp "$container:/tmp/screenshot.png" "$out" > /dev/null
echo "Saved $out"
