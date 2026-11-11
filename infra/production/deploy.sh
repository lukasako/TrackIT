#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
mkdir -p .secrets
chmod 700 .secrets
exec 9>.secrets/deploy.lock
flock -n 9 || { printf '%s\n' 'Ya hay otro despliegue en curso.' >&2; exit 1; }
python3 infra/production/validate-web.py
sh infra/production/compose.sh config --quiet
sh infra/production/compose.sh build api web
sh infra/production/compose.sh up -d --wait db
sh infra/production/backup.sh
sh infra/production/compose.sh stop api
sh infra/production/compose.sh run --rm --no-deps migrate
sh infra/production/compose.sh up -d --wait api web
sh infra/production/compose.sh up -d --wait --force-recreate proxy
sh infra/production/compose.sh ps
