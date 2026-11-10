#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/../.."
mkdir -p .backups
chmod 700 .backups
exec 9>.backups/backup.lock
flock 9
partial=$(mktemp ".backups/trackit-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
trap 'rm -f "$partial"' EXIT HUP INT TERM
sh infra/production/compose.sh exec -T db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" exec pg_dump -h 127.0.0.1 -U postgres -d trackit -Fc' > "$partial"
sh infra/production/compose.sh exec -T db pg_restore --list < "$partial" > /dev/null
backup="$partial.dump"
mv "$partial" "$backup"
(
    cd .backups
    sha256sum "${backup#.backups/}"
) > "$backup.sha256"
find .backups -maxdepth 1 -type f \( -name 'trackit-*.dump' -o -name 'trackit-*.dump.sha256' \) -mmin +10080 -delete
printf 'Respaldo creado: %s\n' "$backup"
