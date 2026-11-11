#!/bin/sh
set -eu
[ -t 0 ] || { printf '%s\n' 'Usá una terminal interactiva.' >&2; exit 1; }
cd "$(dirname "$0")/../.."
printf 'Correo del ADMIN existente: '
IFS= read -r RECOVERY_EMAIL
printf 'Nueva contraseña: '
trap 'stty echo; unset RECOVERY_PASSWORD confirmation' EXIT HUP INT TERM
stty -echo
IFS= read -r RECOVERY_PASSWORD
printf '\nRepetir contraseña: '
IFS= read -r confirmation
stty echo
printf '\n'
[ "$RECOVERY_PASSWORD" = "$confirmation" ] || { printf '%s\n' 'Las contraseñas no coinciden.' >&2; exit 1; }
unset confirmation
printf 'Escribí RECUPERAR para cambiar la contraseña y revocar las sesiones de esta cuenta: '
IFS= read -r confirmation
[ "$confirmation" = RECUPERAR ] || { printf '%s\n' 'Cancelado.'; exit 1; }
unset confirmation
export RECOVERY_EMAIL RECOVERY_PASSWORD
sh infra/production/compose.sh run --rm --no-deps \
    -e SPRING_PROFILES_ACTIVE=production,admin-recovery \
    -e SPRING_MAIN_WEB_APPLICATION_TYPE=none \
    -e ALERTS_ENABLED=false -e PUSH_ENABLED=false \
    -e RECOVERY_EMAIL -e RECOVERY_PASSWORD api
