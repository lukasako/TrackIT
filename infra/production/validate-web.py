import argparse
import os
from pathlib import Path
import re

PUBLIC_KEYS = {'API_DOMAIN', 'WEB_DOMAIN', 'CORS_ALLOWED_ORIGINS'}

def validate(values):
    api = values.get('API_DOMAIN', '')
    web = values.get('WEB_DOMAIN', 'trackit.uno')
    for name, domain in [('API_DOMAIN', api), ('WEB_DOMAIN', web)]:
        if len(domain) > 253 or '.' not in domain or not all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label) for label in domain.split('.')):
            raise ValueError(f'{name} debe ser un hostname público, sin esquema, puerto ni rutas.')
    if api == web:
        raise ValueError('API_DOMAIN y WEB_DOMAIN deben ser diferentes.')
    origins = {value.strip().rstrip('/') for value in values.get('CORS_ALLOWED_ORIGINS', '').split(',')}
    if 'https://' + web not in origins:
        raise ValueError('CORS_ALLOWED_ORIGINS debe autorizar exactamente https://WEB_DOMAIN.')


def main():
    parser = argparse.ArgumentParser(description='Validar dominios y origen autorizado antes de publicar web.')
    parser.add_argument('--env-file', type=Path, default=Path(__file__).resolve().parents[2] / '.secrets/production.env')
    args = parser.parse_args()
    try:
        values = {}
        for line in args.env_file.read_text().splitlines():
            key, separator, value = line.partition('=')
            if separator and key.strip() in PUBLIC_KEYS:
                values[key.strip()] = value.strip().strip('"').strip("'")
        values.update({key: os.environ[key] for key in PUBLIC_KEYS if key in os.environ})
        validate(values)
    except OSError:
        raise SystemExit('No se pudo leer la configuración de producción.') from None
    except ValueError as error:
        raise SystemExit(str(error)) from None
    print('Dominios web/API y origen CORS coherentes. No se modificaron secretos.')


if __name__ == '__main__':
    main()
