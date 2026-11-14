import getpass
import os
from pathlib import Path
import re
from datetime import datetime, timezone

def configure(root=None):
    root = root or Path(__file__).resolve().parents[2]
    folder = root / '.secrets'
    config = folder / 'production.env'
    if not config.is_file():
        raise SystemExit('Primero prepará la configuración de producción.')
    folder.chmod(0o700)
    text = config.read_text()
    if re.search(r'^PRODUCTION_MAIL_ENABLED=true$', text, re.M):
        raise SystemExit('El correo ya está habilitado. Deshabilitalo antes de reconfigurar credenciales.')
    if input('¿trackit.uno está verificado en EnvíaloSimple? Escribí VERIFICADO: ').strip() != 'VERIFICADO':
        raise SystemExit('Verificá el dominio antes de configurar el envío.')
    username = input('Usuario SMTP de Integración SMTP: ').strip()
    if not re.fullmatch(r'[A-Za-z0-9@._-]{1,255}', username):
        raise SystemExit('El usuario SMTP tiene un formato no admitido.')
    password = getpass.getpass('Contraseña SMTP (oculta): ')
    if not password or len(password) > 8192 or any(c in password for c in '\r\n\x00'):
        raise SystemExit('Contraseña SMTP inválida.')
    stop = input('Vencimiento de prueba/créditos (UTC, YYYY-MM-DDTHH:MM:SSZ): ').strip()
    try:
        date = datetime.strptime(stop, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
        if date <= datetime.now(timezone.utc):
            raise ValueError()
    except ValueError:
        raise SystemExit('Ingresá un vencimiento UTC futuro válido.')
    secret = folder / 'smtp-password'
    if secret.exists():
        raise SystemExit('El archivo SMTP ya existe; se conserva. Revisalo antes de reemplazarlo explícitamente.')
    values = {
        'PRODUCTION_MAIL_ENABLED': 'false',
        'MAIL_SMTP_HOST': 'smtp.envialosimple.email', 'MAIL_SMTP_PORT': '587',
        'MAIL_SMTP_USERNAME': username, 'SMTP_CREDENTIALS_FILE': str(secret),
        'MAIL_FROM': 'notificaciones@trackit.uno', 'MAIL_MONTHLY_LIMIT': '1000', 'MAIL_HOURLY_LIMIT': '100',
        'MAIL_STOP_AT': stop,
    }
    for key, value in values.items():
        line = f'{key}={value}'
        text = re.sub(r'^' + key + r'=.*$', lambda _: line, text, flags=re.M) if re.search(r'^' + key + '=', text, re.M) else text.rstrip('\n') + '\n' + line + '\n'
    fd = os.open(secret, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
    os.fchmod(fd, 0o644)
    with os.fdopen(fd, 'w') as file:
        file.write(password)
    config.chmod(0o600)
    config.write_text(text)
    print('Configuración SMTP guardada sin mostrar credenciales. El envío sigue desactivado.')
    print('Tras revisar, cambiar PRODUCTION_MAIL_ENABLED=true y volver a desplegar. Solo se encolarán eventos nuevos.')


if __name__ == "__main__":
    configure()
