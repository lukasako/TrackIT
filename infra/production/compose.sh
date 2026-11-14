#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
if [ ! -f .secrets/production.env ]; then
    printf '%s\n' 'Primero ejecutá infra/production/configure.py.' >&2
    exit 1
fi
push=$(sed -n 's/^PRODUCTION_PUSH_ENABLED=//p' .secrets/production.env)
mail=$(sed -n 's/^PRODUCTION_MAIL_ENABLED=//p' .secrets/production.env)
mail=${mail:-false}
case "$push/$mail" in
    true/true) exec docker compose --env-file .secrets/production.env -f compose.production.yaml -f compose.production.push.yaml -f compose.production.mail.yaml "$@" ;;
    true/false) exec docker compose --env-file .secrets/production.env -f compose.production.yaml -f compose.production.push.yaml "$@" ;;
    false/true) exec docker compose --env-file .secrets/production.env -f compose.production.yaml -f compose.production.mail.yaml "$@" ;;
    false/false) exec docker compose --env-file .secrets/production.env -f compose.production.yaml "$@" ;;
    *) printf '%s\n' 'PRODUCTION_PUSH_ENABLED y PRODUCTION_MAIL_ENABLED deben ser true o false.' >&2; exit 1 ;;
esac
