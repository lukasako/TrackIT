import type { Role } from "../auth/roles.ts";

export type Profile = {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  department: string | null;
  phone: string | null;
  employeeId: string | null;
  position: string | null;
  managerId: string | null;
  locationId: string | null;
  roles: Role[];
};
type Tokens = { accessToken: string; expiresIn: number; user: Profile };
export class ApiError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;
  constructor(
    status: number,
    code: string,
    message: string,
    fields: Record<string, string> = {},
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
export const errorMessage = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "No pudimos confirmar la operación. Revisá la conexión y actualizá los datos antes de volver a intentarlo.";
type Lock = <T>(action: () => Promise<T>) => Promise<T>;

export function apiBase(
  value: string,
  origin: string,
  development: boolean,
): string {
  const url = new URL(value, origin);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname.replace(/\/$/, "") !== "/api/v1" ||
    (url.protocol !== "https:" &&
      !(
        development &&
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      ))
  ) {
    throw new Error("Configurá una API HTTPS terminada en /api/v1.");
  }
  return url.href.replace(/\/$/, "");
}

export class WebApi {
  private token: string | null = null;
  private expiresAt = 0;
  private epoch = 0;
  private refreshFlight: Promise<Profile> | null = null;
  private restoreFlight: Promise<Profile | null> | null = null;
  private listeners = new Set<(user: Profile | null) => void>();
  readonly base: string;
  private fetcher: typeof fetch;
  private lock: Lock;
  private broadcast: () => void;
  constructor(
    base: string,
    fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
    lock: Lock = (action) => action(),
    broadcast: () => void = () => {},
  ) {
    this.base = base;
    this.fetcher = fetcher;
    this.lock = lock;
    this.broadcast = broadcast;
  }
  subscribe(listener: (user: Profile | null) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  clear() {
    this.refreshFlight = null;
    this.restoreFlight = null;
    this.epoch++;
    this.token = null;
    this.expiresAt = 0;
    this.listeners.forEach((listener) => listener(null));
  }
  private current(epoch: number) {
    if (epoch !== this.epoch)
      throw new ApiError(
        401,
        "SESSION_CHANGED",
        "La sesión cambió. Ingresá nuevamente.",
      );
  }
  private async send<T>(
    path: string,
    options: RequestInit = {},
    token?: string | null,
    format: "json" | "csv" | "xlsx" = "json",
  ): Promise<T> {
    if (
      !path.startsWith("/") ||
      path.startsWith("//") ||
      path.includes("..") ||
      path.includes("#")
    )
      throw new Error("Ruta de API inválida.");
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) controller.abort();
    const timer = setTimeout(abort, 20000);
    try {
      const headers = new Headers(options.headers);
      headers.set("Accept", format === "csv" ? "text/csv, application/json" : format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json" : "application/json");
      headers.set("X-Trackit-CSRF", "1");
      if (options.body instanceof FormData) headers.delete("Content-Type");
      else if (options.body) headers.set("Content-Type", "application/json");
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const response = await this.fetcher(this.base + path, {
        ...options,
        headers,
        credentials: "include",
        cache: "no-store",
        redirect: "error",
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new ApiError(
          response.status,
          body.code ?? "API_ERROR",
          response.status >= 500
            ? "Ocurrió un problema en el servidor. Intentá nuevamente más tarde."
            : (body.message ?? "No pudimos completar la operación."),
          body.fields ?? {},
        );
      }
      if (format !== "json") {
        const contentType = format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        if (response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== contentType)
          throw new ApiError(502, "INVALID_DOWNLOAD", "El servidor no devolvió un archivo válido.");
        return (await response.blob()) as T;
      }
      return response.status === 204
        ? (undefined as T)
        : ((await response.json()) as T);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
    }
  }
  private accept(tokens: Tokens, epoch: number): Profile {
    this.current(epoch);
    if (tokens.user.roles.length !== 1)
      throw new ApiError(
        401,
        "INVALID_PROFILE",
        "La cuenta no tiene un rol válido.",
      );
    this.token = tokens.accessToken;
    this.expiresAt = Date.now() + tokens.expiresIn * 1000;
    this.listeners.forEach((listener) => listener(tokens.user));
    return tokens.user;
  }
  async login(email: string, password: string): Promise<Profile> {
    this.clear();
    const epoch = this.epoch;
    try {
      return await this.lock(async () => {
        this.current(epoch);
        const tokens = await this.send<Tokens>("/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password,
            clientType: "WEB",
          }),
        });
        const user = this.accept(tokens, epoch);
        this.broadcast();
        return user;
      });
    } catch (error) {
      if (epoch === this.epoch) this.clear();
      throw error;
    }
  }
  private refresh(): Promise<Profile> {
    if (this.refreshFlight) return this.refreshFlight;
    const epoch = this.epoch;
    const promise = this.lock(async () => {
      this.current(epoch);
      const tokens = await this.send<Tokens>("/auth/refresh", {
        method: "POST",
      });
      return this.accept(tokens, epoch);
    }).catch((error) => {
      if (epoch === this.epoch) this.clear();
      throw error;
    });
    const flight = promise.finally(() => {
      if (this.refreshFlight === flight) this.refreshFlight = null;
    });
    this.refreshFlight = flight;
    return flight;
  }
  restore(): Promise<Profile | null> {
    if (this.restoreFlight) return this.restoreFlight;
    const promise = this.refresh().catch((error) => {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    });
    const flight = promise.finally(() => {
      if (this.restoreFlight === flight) this.restoreFlight = null;
    });
    this.restoreFlight = flight;
    return flight;
  }
  request<T>(path: string, options: RequestInit = {}): Promise<T> {
    return this.authorized<T>(path, options, "json");
  }
  downloadCsv(path: string, options: { signal?: AbortSignal } = {}): Promise<Blob> {
    return this.authorized<Blob>(path, { method: "GET", ...options }, "csv");
  }
  downloadWorkbook(path: string, options: { signal?: AbortSignal } = {}): Promise<Blob> {
    return this.authorized<Blob>(path, { method: "GET", ...options }, "xlsx");
  }
  private async authorized<T>(path: string, options: RequestInit, format: "json" | "csv" | "xlsx"): Promise<T> {
    if (path.startsWith("/auth/"))
      throw new Error("Usá el transporte de sesión.");
    const epoch = this.epoch;
    if (!this.token)
      throw new ApiError(
        401,
        "UNAUTHENTICATED",
        "Iniciá sesión para continuar.",
      );
    if (Date.now() >= this.expiresAt - 15000) await this.refresh();
    this.current(epoch);
    const token = this.token;
    try {
      const result = await this.send<T>(path, options, token, format);
      this.current(epoch);
      return result;
    } catch (error) {
      this.current(epoch);
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      if (this.token === token) await this.refresh();
      this.current(epoch);
      try {
        const result = await this.send<T>(path, options, this.token, format);
        this.current(epoch);
        return result;
      } catch (failure) {
        this.current(epoch);
        if (failure instanceof ApiError && failure.status === 401) this.clear();
        throw failure;
      }
    }
  }
  async completePasswordReset(token: string, newPassword: string): Promise<void> {
    await this.send<void>("/auth/password-reset/confirm", { method: "POST", body: JSON.stringify({ token, newPassword }) });
    this.clear();
    this.broadcast();
  }
  async syncProfile(): Promise<void> {
    const user = await this.request<Profile>("/me");
    this.listeners.forEach((listener) => listener(user));
  }
  async logout(): Promise<void> {
    this.clear();
    this.broadcast();
    await this.lock(() => this.send<void>("/auth/logout", { method: "POST" }));
  }
}
