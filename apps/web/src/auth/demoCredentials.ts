const PASSWORD_OVERRIDES_KEY = "track-it-demo-password-hashes-v1";
export const DEFAULT_DEMO_PASSWORD = "TrackIT2026!";

type PasswordHashMap = Record<string, string>;

function loadPasswordHashes(): PasswordHashMap {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PASSWORD_OVERRIDES_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
  } catch {
    return {};
  }
}

async function hashPassword(userId: string, password: string): Promise<string> {
  if (typeof globalThis.crypto === "undefined" || !globalThis.crypto.subtle) {
    throw new Error("El navegador no permite guardar el cambio de contraseña en este contexto.");
  }
  const input = new TextEncoder().encode(`${userId}\u0000${password}`);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hasDemoPasswordOverride(userId: string): boolean {
  return Boolean(loadPasswordHashes()[userId]);
}

export async function verifyDemoPassword(userId: string, password: string): Promise<boolean> {
  const storedHash = loadPasswordHashes()[userId];
  if (!storedHash) return password === DEFAULT_DEMO_PASSWORD;
  return (await hashPassword(userId, password)) === storedHash;
}

async function storeDemoPassword(userId: string, password: string): Promise<void> {
  const hashes = loadPasswordHashes();
  hashes[userId] = await hashPassword(userId, password);
  try {
    localStorage.setItem(PASSWORD_OVERRIDES_KEY, JSON.stringify(hashes));
  } catch {
    throw new Error("No se pudo guardar la contraseña en este navegador.");
  }
}

export async function changeDemoPassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
  if (!(await verifyDemoPassword(userId, currentPassword))) {
    throw new Error("La contraseña actual no es correcta.");
  }
  await storeDemoPassword(userId, newPassword);
}

export async function resetDemoPassword(userId: string, newPassword: string): Promise<void> {
  await storeDemoPassword(userId, newPassword);
}
