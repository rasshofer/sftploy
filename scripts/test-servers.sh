#!/bin/sh
# Starts the servers used by the integration tests
set -e
cd "$(dirname "$0")/.."

if [ ! -f .test-servers/cert.pem ]; then
  mkdir -p .test-servers
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
    -keyout .test-servers/key.pem -out .test-servers/cert.pem \
    -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost" 2>/dev/null
fi

docker compose up -d "$@"
