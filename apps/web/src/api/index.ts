import { apiBase, WebApi } from "./client";
const base = apiBase(
  import.meta.env.VITE_API_BASE_URL || "/api/v1",
  window.location.origin,
  import.meta.env.DEV,
);
const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("trackit-web-session")
    : null;
export const api = new WebApi(
  base,
  globalThis.fetch.bind(globalThis),
  (action) =>
    navigator.locks
      ? navigator.locks.request(`trackit-auth:${base}`, action)
      : action(),
  () => channel?.postMessage("changed"),
);
if (channel) channel.onmessage = () => api.clear();
