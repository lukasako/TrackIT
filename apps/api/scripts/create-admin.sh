#!/bin/sh
set -eu

if [ ! -t 0 ]; then
    printf '%s\n' 'Ejecutá este comando desde una terminal interactiva.' >&2
    exit 1
fi

cd "$(dirname "$0")/../../.."
docker compose up -d --wait db
printf 'Nombre: '
IFS= read -r BOOTSTRAP_FIRST_NAME
printf 'Apellido: '
IFS= read -r BOOTSTRAP_LAST_NAME
printf 'Correo: '
IFS= read -r BOOTSTRAP_EMAIL
printf 'Contraseña: '
trap 'stty echo; unset BOOTSTRAP_PASSWORD' EXIT
trap 'exit 1' INT TERM
stty -echo
IFS= read -r BOOTSTRAP_PASSWORD
stty echo
printf '\n'
export BOOTSTRAP_FIRST_NAME BOOTSTRAP_LAST_NAME BOOTSTRAP_EMAIL BOOTSTRAP_PASSWORD

docker compose run --rm --no-deps \
    -e SPRING_PROFILES_ACTIVE=bootstrap \
    -e SPRING_MAIN_WEB_APPLICATION_TYPE=none \
    -e BOOTSTRAP_FIRST_NAME -e BOOTSTRAP_LAST_NAME -e BOOTSTRAP_EMAIL -e BOOTSTRAP_PASSWORD api
