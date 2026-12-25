FROM node:22.14.0-alpine AS builder
WORKDIR /app

RUN apk add --no-cache python3 make g++ openssl

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/ai/package.json ./packages/ai/
COPY packages/cricket-engine/package.json ./packages/cricket-engine/
COPY packages/database/package.json ./packages/database/
COPY apps/backend/package.json ./apps/backend/

RUN npm ci --workspace=packages/shared --workspace=packages/ai --workspace=packages/cricket-engine --workspace=packages/database --workspace=apps/backend --include-workspace-root

COPY packages/shared ./packages/shared
COPY packages/ai ./packages/ai
COPY packages/cricket-engine ./packages/cricket-engine
COPY packages/database ./packages/database
COPY apps/backend ./apps/backend

RUN npx prisma generate --schema=packages/database/prisma/schema.prisma \
 && npm run build -w @krikbuzz/shared \
 && npm run build -w @krikbuzz/ai \
 && npm run build -w @krikbuzz/cricket-engine \
 && npm run build -w @krikbuzz/database \
 && npm run build -w @krikbuzz/backend

RUN npm prune --omit=dev

FROM node:22.14.0-alpine AS runtime
WORKDIR /app

RUN apk add --no-cache openssl

ENV NODE_ENV=production
ENV PORT=5000

COPY --from=builder --chown=node:node /app/package.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/packages/shared/package.json ./packages/shared/
COPY --from=builder --chown=node:node /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=node:node /app/packages/ai/package.json ./packages/ai/
COPY --from=builder --chown=node:node /app/packages/ai/dist ./packages/ai/dist
COPY --from=builder --chown=node:node /app/packages/cricket-engine/package.json ./packages/cricket-engine/
COPY --from=builder --chown=node:node /app/packages/cricket-engine/dist ./packages/cricket-engine/dist
COPY --from=builder --chown=node:node /app/packages/database/package.json ./packages/database/
COPY --from=builder --chown=node:node /app/packages/database/dist ./packages/database/dist
COPY --from=builder --chown=node:node /app/packages/database/prisma ./packages/database/prisma
COPY --from=builder --chown=node:node /app/apps/backend/package.json ./apps/backend/
COPY --from=builder --chown=node:node /app/apps/backend/dist ./apps/backend/dist

USER node
EXPOSE 5000

HEALTHCHECK --interval=5s --timeout=3s --start-period=15s --retries=10 \
  CMD node -e "fetch('http://127.0.0.1:5000/api/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/backend/dist/server.js"]
