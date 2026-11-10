import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../../../.env', import.meta.url));
const lines = existsSync(path) ? readFileSync(path, 'utf8').trimEnd().split('\n') : [];
const defaults = {
  API_BIND_ADDRESS: () => '127.0.0.1',
  API_PORT: () => '8080',
  DB_POSTGRES_PASSWORD: () => randomBytes(32).toString('base64url'),
  DB_MIGRATOR_PASSWORD: () => randomBytes(32).toString('base64url'),
  DB_APP_PASSWORD: () => randomBytes(32).toString('base64url'),
  JWT_SECRET_BASE64: () => randomBytes(32).toString('base64'),
  CORS_ALLOWED_ORIGINS: () => 'http://localhost:5173',
  AUTH_COOKIE_SECURE: () => 'false',
};

for (const [key, generate] of Object.entries(defaults)) {
  const pattern = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`);
  const index = lines.findLastIndex((line) => pattern.test(line));
  if (index < 0) {
    lines.push(`${key}=${generate()}`);
  } else {
    const value = lines[index].slice(lines[index].indexOf('=') + 1).trim();
    if (value === '' || value === '""' || value === "''") lines[index] = `${key}=${generate()}`;
  }
}

writeFileSync(path, `${lines.join('\n')}\n`, { mode: 0o600 });
chmodSync(path, 0o600);
console.log('Configuración local lista. Los valores existentes se conservaron y los secretos no se muestran.');
