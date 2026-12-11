#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/setup.sh
docker compose --env-file .local/dev.env up --build -d

base=https://localhost:8443
ready() {
  local endpoint
  for endpoint in /actuator/health /health/user /health/product /health/media; do
    curl -fs --max-time 3 --cacert .local/tls/ca.crt "$base$endpoint" >/dev/null || return 1
  done
}

echo "Waiting for the Gateway and business services."
for attempt in {1..60}; do
  if ready; then
    echo "Marketplace is ready at $base"
    echo "Trust .local/tls/ca.crt in your browser before opening the marketplace."
    exit 0
  fi
  sleep 2
done

echo "The services did not become healthy. Check Docker Compose logs." >&2
exit 1
