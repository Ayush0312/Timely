#!/bin/sh
# Generates a self-signed certificate for local / testing use.
# For production, replace nginx/certs/* with real certificates (e.g. Let's Encrypt).
set -e
cd "$(dirname "$0")/certs"
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout privkey.pem -out fullchain.pem \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
echo "Self-signed cert written to nginx/certs/ (valid 365 days)."
