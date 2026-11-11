#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
web_publication_project="trackit-https-check-$(date +%s)-$$"
web_publication_directory=$(mktemp -d)
export WEB_PUBLICATION_DIRECTORY="$web_publication_directory"
export WEB_PUBLICATION_PROJECT="$web_publication_project"
python3 - <<'PY'
import os, base64, secrets
from pathlib import Path
root = Path(os.environ['WEB_PUBLICATION_DIRECTORY'])
project = os.environ['WEB_PUBLICATION_PROJECT']
values = {
    'API_DOMAIN': 'api.trackit.test:18443', 'WEB_DOMAIN': 'trackit.test:18443',
    'CORS_ALLOWED_ORIGINS': 'https://trackit.test:18443', 'ACME_EMAIL': 'publication@example.invalid',
    'DB_POSTGRES_PASSWORD': secrets.token_urlsafe(32), 'DB_APP_PASSWORD': secrets.token_urlsafe(32),
    'DB_MIGRATOR_PASSWORD': secrets.token_urlsafe(32), 'JWT_SECRET_BASE64': base64.b64encode(secrets.token_bytes(48)).decode(),
    'PUSH_TOKEN_KEY_BASE64': base64.b64encode(secrets.token_bytes(32)).decode(),
    'TRACKIT_API_IMAGE': project + '-api', 'TRACKIT_WEB_IMAGE': project + '-web',
}
path = root / 'test.env'
with open(path, 'w') as file:
    file.write(''.join(key + '=' + value + '\n' for key, value in values.items()))
path.chmod(0o600)
source = Path('infra/production/Caddyfile').read_text()
source = source.replace('{$WEB_DOMAIN:trackit.uno} {', '{$WEB_DOMAIN:trackit.uno} {\n    tls internal')
source = source.replace('{$API_DOMAIN} {', '{$API_DOMAIN} {\n    tls internal')
(root / 'Caddyfile').write_text(source)
(root / 'override.yaml').write_text('services:\n  proxy:\n    ports: !override\n      - "127.0.0.1:18443:18443"\n    volumes:\n      - "' + str(root / 'Caddyfile') + ':/etc/caddy/Caddyfile:ro"\n')
PY
publication_compose() { docker compose -p "$web_publication_project" --env-file "$web_publication_directory/test.env" -f compose.production.yaml -f "$web_publication_directory/override.yaml" "$@"; }
publication_cleanup() {
    publication_status=$?
    trap - EXIT HUP INT TERM
    publication_compose down --volumes >/dev/null 2>&1 || true
    rm -f "$web_publication_directory/test.env" "$web_publication_directory/Caddyfile" "$web_publication_directory/override.yaml" "$web_publication_directory/root.crt"
    rmdir "$web_publication_directory" 2>/dev/null || true
    unset BOOTSTRAP_PASSWORD PUBLICATION_TEST_PASSWORD
    exit "$publication_status"
}
trap publication_cleanup EXIT
trap 'exit 130' HUP INT TERM
publication_compose config --quiet
publication_compose build api web
publication_compose up -d --wait db
publication_compose run --rm --no-deps migrate
publication_compose up -d --wait api web proxy
export BOOTSTRAP_PASSWORD="$(node -e "process.stdout.write('TestOnly42!'+require('crypto').randomBytes(16).toString('hex'))")"
publication_compose run --rm --no-deps -e SPRING_PROFILES_ACTIVE=production,bootstrap \
    -e SPRING_MAIN_WEB_APPLICATION_TYPE=none -e ALERTS_ENABLED=false -e PUSH_ENABLED=false \
    -e BOOTSTRAP_FIRST_NAME=Publication -e BOOTSTRAP_LAST_NAME=Test \
    -e BOOTSTRAP_EMAIL=publication-admin@example.invalid -e BOOTSTRAP_PASSWORD api
publication_proxy_id=$(publication_compose ps -q proxy)
docker cp "$publication_proxy_id:/data/caddy/pki/authorities/local/root.crt" "$web_publication_directory/root.crt"
python3 - <<'PY'
import os, socket, sys, runpy, urllib.request
from pathlib import Path
original = socket.getaddrinfo
def resolve(host, port, *args, **kwargs):
    return original('127.0.0.1' if host in ('trackit.test', 'api.trackit.test') else host, port, *args, **kwargs)
socket.getaddrinfo = resolve
urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler({})))
sys.argv = ['verify.py', 'https://api.trackit.test:18443', '--web-origin', 'https://trackit.test:18443', '--ca-file', str(Path(os.environ['WEB_PUBLICATION_DIRECTORY']) / 'root.crt')]
runpy.run_path('infra/production/verify.py', run_name='__main__')
PY
TRACKIT_PUBLICATION_TEST=true PUBLICATION_TEST_PASSWORD="$BOOTSTRAP_PASSWORD" node apps/web/tests/publication.mjs
