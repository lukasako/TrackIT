#!/bin/sh
set -eu
[ -t 0 ] || { printf '%s\n' 'Usá una terminal interactiva.' >&2; exit 1; }
cd "$(dirname "$0")/../.."
printf 'Nombre: '
IFS= read -r BOOTSTRAP_FIRST_NAME
printf 'Apellido: '
IFS= read -r BOOTSTRAP_LAST_NAME
printf 'Correo: '
IFS= read -r BOOTSTRAP_EMAIL
printf 'Contraseña: '
trap 'stty echo; unset BOOTSTRAP_PASSWORD' EXIT HUP INT TERM
stty -echo
IFS= read -r BOOTSTRAP_PASSWORD
stty echo
printf '\n'
export BOOTSTRAP_FIRST_NAME BOOTSTRAP_LAST_NAME BOOTSTRAP_EMAIL BOOTSTRAP_PASSWORD
sh infra/production/compose.sh run --rm --no-deps \
    -e SPRING_PROFILES_ACTIVE=production,bootstrap \
    -e SPRING_MAIN_WEB_APPLICATION_TYPE=none \
    -e ALERTS_ENABLED=false -e PUSH_ENABLED=false \
    -e BOOTSTRAP_FIRST_NAME -e BOOTSTRAP_LAST_NAME -e BOOTSTRAP_EMAIL -e BOOTSTRAP_PASSWORD api
