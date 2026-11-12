import argparse
import json
import re
import ssl
import socket
import urllib.error
import urllib.request
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description='Comprobar HTTPS, readiness y protección de la API.')
parser.add_argument('origin')
parser.add_argument('--ca-file', help='CA de confianza explícita para un entorno de prueba.')
parser.add_argument('--web-origin', help='Comprobar también el origen HTTPS de la interfaz web.')
args = parser.parse_args()
url = urlsplit(args.origin)
if url.scheme != 'https' or not url.hostname or url.username or url.password or url.path not in ('', '/') or url.query or url.fragment:
    parser.error('Usá el origen HTTPS público de la API, sin rutas ni credenciales.')
context = ssl.create_default_context(cafile=args.ca_file)
web = urlsplit(args.web_origin or '')
if args.web_origin and (web.scheme != 'https' or not web.hostname or web.username or web.password or web.path not in ('', '/') or web.query or web.fragment):
    parser.error('Usá el origen HTTPS de web, sin rutas ni credenciales.')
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
    if args.web_origin:
        origin = args.web_origin.rstrip('/')
        with urllib.request.urlopen(origin + '/', timeout=20, context=context) as response:
            html = response.read().decode('utf-8')
            if response.status != 200 or 'text/html' not in response.headers.get('Content-Type', '') or '<title>Track IT' not in html:
                raise RuntimeError('Web no devolvió la aplicación esperada.')
            if response.headers.get('X-Content-Type-Options') != 'nosniff' or not response.headers.get('Strict-Transport-Security'):
                raise RuntimeError('Faltan cabeceras de seguridad web.')
            if 'https://' + url.netloc not in response.headers.get('Content-Security-Policy', ''):
                raise RuntimeError('La política web no autoriza la API configurada.')
            if 'frame-src https://www.openstreetmap.org;' not in response.headers.get('Content-Security-Policy', ''):
                raise RuntimeError('La política web no autoriza el mapa externo configurado.')
            if 'no-cache' not in response.headers.get('Cache-Control', ''):
                raise RuntimeError('La página de entrada no permite actualizar correctamente la versión.')
        scripts = re.findall(r'<script[^>]+src="(/assets/[^"?#]+\.js)"', html)
        if not scripts:
            raise RuntimeError('No se encontró el bundle web.')
        for path in scripts:
            with urllib.request.urlopen(origin + path, timeout=20, context=context) as response:
                body = response.read().decode('utf-8')
                if response.status != 200 or 'javascript' not in response.headers.get('Content-Type', '') or 'immutable' not in response.headers.get('Cache-Control', ''):
                    raise RuntimeError('El bundle web no se sirve correctamente.')
                if '@trackit.demo' in body or 'demo-asset-' in body or 'INITIAL_DEMO_ASSETS' in body:
                    raise RuntimeError('El bundle contiene registros de versiones anteriores.')
        with urllib.request.urlopen(origin + '/usuarios', timeout=20, context=context) as response:
            if response.status != 200 or '<title>Track IT' not in response.read().decode('utf-8'):
                raise RuntimeError('La navegación directa de la SPA no funciona.')
        for path in ['/.env', '/.git/config', '/src/main.tsx', '/package.json', '/assets/missing-file.js']:
            try:
                urllib.request.urlopen(origin + path, timeout=20, context=context)
                raise RuntimeError('Web no está bloqueando una ruta privada o un asset inexistente.')
            except urllib.error.HTTPError as error:
                if error.code != 404:
                    raise RuntimeError('Respuesta inesperada al comprobar archivos privados.')
except Exception as error:
    detail = str(error) if type(error) is RuntimeError else 'Revisar proxy, certificados y estado de la API.'
    if isinstance(error, urllib.error.HTTPError):
        detail = f'Respuesta HTTP {error.code} inesperada durante la verificación.'
    elif isinstance(error, urllib.error.URLError):
        reason = error.reason
        if isinstance(reason, ssl.SSLCertVerificationError):
            detail = 'El certificado HTTPS no pudo validarse. Revisar dominio, cadena de confianza y certificados del proxy; no desactivar TLS.'
        elif isinstance(reason, socket.gaierror):
            detail = 'No se pudo resolver el dominio por DNS desde este equipo.'
        elif isinstance(reason, ConnectionRefusedError):
            detail = 'La conexión fue rechazada. Si el proxy acaba de reiniciarse, repetir la verificación; si persiste, revisar su estado y logs.'
        elif isinstance(reason, TimeoutError):
            detail = 'Se agotó el tiempo de conexión HTTPS. Revisar conectividad, firewall y proxy.'
        else:
            detail = 'No se pudo establecer la conexión HTTPS. Si el proxy acaba de reiniciarse, repetir la verificación; si persiste, revisar DNS, certificados y logs.'
    raise SystemExit(f'Verificación fallida ({type(error).__name__}): {detail}') from None
print('HTTPS válido, API lista y perfil protegido con HTTP 401 JSON.' + (' Web, rutas SPA, assets y cabeceras verificados.' if args.web_origin else ''))
