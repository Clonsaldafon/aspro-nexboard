FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY frontend/package*.json .
RUN npm ci --no-audit --no-fund
FROM deps AS build
COPY frontend/ .
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
