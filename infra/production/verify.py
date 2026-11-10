import argparse
import json
import ssl
import urllib.error
import urllib.request
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description='Comprobar HTTPS, readiness y protección de la API.')
parser.add_argument('origin')
parser.add_argument('--ca-file', help='CA de confianza explícita para un entorno de prueba.')
args = parser.parse_args()
url = urlsplit(args.origin)
if url.scheme != 'https' or not url.hostname or url.username or url.password or url.path not in ('', '/') or url.query or url.fragment:
    parser.error('Usá el origen HTTPS público de la API, sin rutas ni credenciales.')
context = ssl.create_default_context(cafile=args.ca_file)
try:
    with urllib.request.urlopen(args.origin.rstrip('/') + '/actuator/health/readiness', timeout=20, context=context) as response:
        if response.status != 200 or json.load(response).get('status') != 'UP':
            raise RuntimeError('La API no está lista.')
    try:
        urllib.request.urlopen(args.origin.rstrip('/') + '/api/v1/me', timeout=20, context=context)
        raise RuntimeError('El perfil respondió sin autenticación.')
    except urllib.error.HTTPError as error:
        if error.code != 401 or not isinstance(json.load(error).get('code'), str):
            raise RuntimeError('La API no devolvió el error de autenticación esperado.')
except Exception as error:
    raise SystemExit(f'Verificación fallida ({type(error).__name__}); revisar proxy, certificados y estado de la API.') from None
print('HTTPS válido, API lista y perfil protegido con HTTP 401 JSON.')
