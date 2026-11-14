import argparse
import base64
import os
from pathlib import Path
import re
import secrets
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description='Configurar producción sin imprimir secretos.')
parser.add_argument('--domain', required=True)
parser.add_argument('--web-origin', required=True)
arguments = parser.parse_args()
if len(arguments.domain) > 253 or '.' not in arguments.domain or not all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label) for label in arguments.domain.split('.')):
    parser.error('Indicá un hostname público, sin esquema ni rutas.')
origin = urlsplit(arguments.web_origin)
if any(ord(character) < 32 for character in arguments.web_origin) or origin.scheme != 'https' or not origin.hostname or origin.username or origin.password or origin.path not in ('', '/') or origin.query or origin.fragment:
    parser.error('El origen web debe ser HTTPS y no contener rutas, credenciales ni parámetros.')
if origin.port not in (None, 443) or origin.hostname == arguments.domain or not all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label) for label in origin.hostname.split('.')) or '.' not in origin.hostname:
    parser.error('El dominio web debe ser público, diferente de la API y utilizar HTTPS en el puerto estándar.')
root = Path(__file__).resolve().parents[2]
directory = root / '.secrets'
directory.mkdir(mode=0o700, exist_ok=True)
directory.chmod(0o700)
path = directory / 'production.env'
if path.exists():
    path.chmod(0o600)
    print('La configuración ya existe y se conserva. Editala explícitamente si necesitás cambiarla.')
    raise SystemExit(0)
email = input('Correo para avisos del certificado HTTPS: ').strip()
if not re.fullmatch(r'[^\s=@]+@[^\s=@]+\.[^\s=@]+', email):
    parser.error('Correo inválido.')
values = {
    'API_DOMAIN': arguments.domain,
    'WEB_DOMAIN': origin.hostname,
    'ACME_EMAIL': email,
    'CORS_ALLOWED_ORIGINS': 'https://' + origin.hostname,
    'DB_POSTGRES_PASSWORD': secrets.token_urlsafe(32),
    'DB_MIGRATOR_PASSWORD': secrets.token_urlsafe(32),
    'DB_APP_PASSWORD': secrets.token_urlsafe(32),
    'JWT_SECRET_BASE64': base64.b64encode(secrets.token_bytes(48)).decode(),
    'PUSH_TOKEN_KEY_BASE64': base64.b64encode(secrets.token_bytes(32)).decode(),
    'FCM_PROJECT_ID': 'trackit-dv',
    'FCM_CREDENTIALS_FILE': '',
    'PRODUCTION_PUSH_ENABLED': 'false',
    'PRODUCTION_MAIL_ENABLED': 'false',
}
fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, 'w') as destination:
    destination.write(''.join(f'{key}={value}\n' for key, value in values.items()))
print('Configuración creada en .secrets/production.env; secretos generados y no mostrados.')
