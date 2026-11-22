import type { Profile, Tokens } from "./contracts.ts";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError))
    return "No se pudo completar la operación. Volvé a intentar.";
  if (error.status === 401)
    return "La sesión venció o las credenciales no son válidas. Iniciá sesión nuevamente.";
  if (error.status === 403)
    return "No tenés permiso para realizar esta operación.";
  if (error.status === 404)
    return "La información ya no está disponible para tu cuenta.";
  if (error.status === 429)
    return "Demasiados intentos. Esperá cinco minutos antes de volver a ingresar.";
  if (error.code === "CONFIGURATION")
    return "Falta configurar una dirección válida de la API.";
  if (error.code === "SESSION_CHANGED")
    return "La sesión cambió. Volvé a ingresar.";
  if (error.code === "STORAGE")
    return "No se pudo acceder al almacenamiento seguro del dispositivo.";
  if (error.code === "NETWORK")
    return "No se pudo conectar al servidor. Revisá la conexión y volvé a intentar.";
  if (error.code === "MANAGER_REQUIRED" || error.code === "INVALID_MANAGER")
    return "Tu cuenta necesita un Manager activo para solicitar equipamiento. Pedí a RH o Soporte que revise tu responsable.";
  if (error.code === "ASSET_NOT_FOUND") return "Uno de los equipos ya no está asignado a tu cuenta. Revisá Mis activos.";
  if (["INVALID_CATEGORY", "INACTIVE_CATEGORY"].includes(error.code)) return "La categoría elegida ya no está disponible. Actualizá las categorías del pedido.";
  if (["VALIDATION_ERROR", "INVALID_ITEMS", "MISSING_ITEMS", "MISSING_ASSETS", "INVALID_QUANTITY", "INVALID_ASSETS"].includes(error.code)) return "Revisá los campos, los equipos y las cantidades de tu solicitud.";
  if (error.code === "PUSH_NOT_CONFIGURED")
    return "El servidor todavía no tiene configurado el registro push.";
  return "No se pudo completar la operación. Volvé a intentar.";
}
export function validateBaseUrl(
  value: string | undefined,
  development: boolean,
): string {
  try {
    const url = new URL(value ?? "");
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !["https:", ...(development ? ["http:"] : [])].includes(url.protocol)
    )
      throw new Error();
    if (url.pathname.replace(/\/$/, "") !== "/api/v1") throw new Error();
    return url.toString().replace(/\/$/, "");
  } catch {
    throw new ApiError(0, "CONFIGURATION");
  }
}
export interface StoredSession {
  refreshToken: string;
  baseUrl: string;
  pending: boolean;
}
export interface Vault {
  read(): Promise<StoredSession | null>;
  write(value: StoredSession): Promise<void>;
  clear(): Promise<void>;
}
type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;
export class ApiClient {
  private access: string | null = null;
  private refreshToken: string | null = null;
  private expiresAt = 0;
  private generation = 0;
  private rotation: Promise<void> | null = null;
  private listener: (user: Profile | null) => void = () => {};
  constructor(
    private baseUrl: string,
    private vault: Vault,
    private fetcher: Fetcher = fetch,
    private now = Date.now,
  ) {}
  onSession(listener: (user: Profile | null) => void) {
    this.listener = listener;
  }
  private async raw<T>(path: string, init: RequestInit = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await this.fetcher(`${this.baseUrl}${path}`, {
        ...init,
        credentials: "omit",
        redirect: "error",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
        },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new ApiError(
          response.status,
          typeof body.code === "string" ? body.code : "HTTP_ERROR",
        );
      }
      return response.status === 204
        ? (undefined as T)
        : ((await response.json()) as T);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(0, "NETWORK");
    } finally {
      clearTimeout(timer);
    }
  }
  private async save(tokens: Tokens, generation: number) {
    if (generation !== this.generation)
      throw new ApiError(0, "SESSION_CHANGED");
    if (
      !tokens.refreshToken ||
      !tokens.accessToken ||
      !tokens.user?.id ||
      !Number.isFinite(tokens.expiresIn)
    )
      throw new ApiError(0, "INVALID_RESPONSE");
    try {
      await this.vault.write({
        refreshToken: tokens.refreshToken,
        baseUrl: this.baseUrl,
        pending: false,
      });
    } catch {
      throw new ApiError(0, "STORAGE");
    }
    if (generation !== this.generation) {
      await this.vault.clear();
      throw new ApiError(0, "SESSION_CHANGED");
    }
    this.refreshToken = tokens.refreshToken;
    this.access = tokens.accessToken;
    this.expiresAt = this.now() + tokens.expiresIn * 1000;
    this.listener(tokens.user);
  }
  async login(email: string, password: string) {
    const generation = ++this.generation;
    const tokens = await this.raw<Tokens>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, clientType: "MOBILE" }),
    });
    try {
      await this.save(tokens, generation);
    } catch (error) {
      await this.raw("/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      }).catch(() => {});
      throw error;
    }
  }
  async restore() {
    let stored: StoredSession | null;
    try {
      stored = await this.vault.read();
    } catch {
      throw new ApiError(0, "STORAGE");
    }
    if (!stored) return;
    if (stored.baseUrl !== this.baseUrl || stored.pending) {
      await this.vault.clear();
      return;
    }
    this.refreshToken = stored.refreshToken;
    await this.rotate();
  }
  private rotate(): Promise<void> {
    if (this.rotation) return this.rotation;
    const generation = this.generation;
    const refreshToken = this.refreshToken;
    this.rotation = (async () => {
      if (!refreshToken) throw new ApiError(401, "UNAUTHENTICATED");
      try {
        await this.vault.write({
          refreshToken,
          baseUrl: this.baseUrl,
          pending: true,
        });
        const tokens = await this.raw<Tokens>("/auth/refresh", {
          method: "POST",
          body: JSON.stringify({ refreshToken }),
        });
        await this.save(tokens, generation);
      } catch (error) {
        if (generation === this.generation) await this.forget();
        throw error;
      }
    })().finally(() => {
      this.rotation = null;
    });
    return this.rotation;
  }
  private async forget() {
    ++this.generation;
    this.access = null;
    this.refreshToken = null;
    this.expiresAt = 0;
    this.listener(null);
    try {
      await this.vault.clear();
    } catch {
      throw new ApiError(0, "STORAGE");
    }
  }
  async logout(): Promise<boolean> {
    const rotation = this.rotation;
    if (rotation) await rotation.catch(() => {});
    const refreshToken = this.refreshToken;
    let storageError: unknown;
    try {
      await this.forget();
    } catch (failure) {
      storageError = failure;
    }
    let revoked = !refreshToken;
    try {
      if (refreshToken)
        await this.raw("/auth/logout", {
          method: "POST",
          body: JSON.stringify({ refreshToken }),
        });
      revoked = true;
    } catch {
      revoked = false;
    }
    if (storageError) throw storageError;
    return revoked;
  }
  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!/^\/me(?:[/?]|$)/.test(path))
      throw new ApiError(403, "PERSONAL_SCOPE_ONLY");
    const generation = this.generation;
    if (!this.access || this.now() >= this.expiresAt - 30000)
      await this.rotate();
    if (generation !== this.generation)
      throw new ApiError(0, "SESSION_CHANGED");
    const token = this.access;
    const send = () =>
      this.raw<T>(path, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${this.access}` },
      });
    let result: T;
    try {
      result = await send();
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        error.status !== 401 ||
        generation !== this.generation
      )
        throw error;
      if (this.access === token) await this.rotate();
      try {
        result = await send();
      } catch (retryError) {
        if (
          retryError instanceof ApiError &&
          retryError.status === 401 &&
          generation === this.generation
        )
          await this.forget();
        throw retryError;
      }
    }
    if (generation !== this.generation)
      throw new ApiError(0, "SESSION_CHANGED");
    return result;
  }
}
