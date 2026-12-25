FROM node:22.14.0-alpine AS frontend-builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/frontend/package.json ./apps/frontend/

RUN npm ci --workspace=packages/shared --workspace=apps/frontend --include-workspace-root

COPY packages/shared ./packages/shared
COPY apps/frontend ./apps/frontend

ENV VITE_API_BASE_URL=/api
ENV VITE_WS_PATH=/ws
ENV VITE_AUTH_PASSWORD_MIN_LENGTH=15
ENV VITE_PWA_ENABLED=true
ENV VITE_VOICE_ENABLED=true
ENV VITE_DEFAULT_VOICE_LANGUAGE=en-IN

RUN npm run build -w @krikbuzz/shared \
 && npm run build -w @krikbuzz/frontend

FROM nginx:1.27.4-alpine AS runtime
COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infra/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-builder /app/apps/frontend/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=10 \
  CMD wget -qO- http://127.0.0.1/api/health | grep -q '"ok"' || exit 1
