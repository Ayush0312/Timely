#!/bin/sh
# Generates a self-signed certificate for local or internal (intranet) use.
# Usage: ./gen-selfsigned.sh [hostname-or-IP ...]
#   e.g. ./gen-selfsigned.sh timely.corp.local 10.20.30.40
# With no arguments, the cert is issued for localhost only.
# For production on the public internet, use real certificates instead.
set -e
cd "$(dirname "$0")/certs"
CN="${1:-localhost}"
SAN="DNS:localhost,IP:127.0.0.1"
for arg in "$@"; do
  case "$arg" in
    *[!0-9.]*) SAN="$SAN,DNS:$arg" ;;  # hostname
    *)         SAN="$SAN,IP:$arg"  ;;  # IPv4 address
  esac
done
openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
  -keyout privkey.pem -out fullchain.pem \
  -subj "/CN=$CN" -addext "subjectAltName=$SAN"
echo "Self-signed cert for CN=$CN written to nginx/certs/ (valid ~27 months)."
echo "SANs: $SAN"
