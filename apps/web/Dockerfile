FROM node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig*.json vite.config.ts index.html ./
COPY src ./src
COPY public ./public
ARG VITE_API_BASE_URL
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN node -e 'try { const u = new URL(process.env.VITE_API_BASE_URL); if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || u.pathname.replace(/\/$/, "") !== "/api/v1") throw Error(); } catch { console.error("Definí VITE_API_BASE_URL como URL HTTPS terminada en /api/v1, sin credenciales ni parámetros."); process.exit(1); }'
RUN npm run build

FROM caddy:2.11.9-alpine@sha256:0bbb055bda6793c999bde78b1b5ce3e89f829fb031af2cf50056ea1246559fee AS runtime
COPY --from=build --chown=1000:1000 /workspace/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
USER 1000:1000
EXPOSE 8080
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
