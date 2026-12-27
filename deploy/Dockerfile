FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY frontend/package*.json .
RUN npm ci --no-audit --no-fund
FROM deps AS build
COPY frontend/ .
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=deps /app/node_modules/swagger-ui-dist/swagger-ui-bundle.js /app/node_modules/swagger-ui-dist/swagger-ui.css /app/node_modules/swagger-ui-dist/favicon-32x32.png /app/node_modules/swagger-ui-dist/LICENSE /app/node_modules/swagger-ui-dist/swagger-ui-bundle.js.LICENSE.txt /srv/swagger/
COPY --from=build /app/dist /srv
