FROM node:22.14.0-alpine AS builder
WORKDIR /app

RUN apk add --no-cache openssl

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/cricket-engine/package.json ./packages/cricket-engine/
COPY packages/ai/package.json ./packages/ai/
COPY packages/database/package.json ./packages/database/
COPY apps/simulator/package.json ./apps/simulator/

RUN npm ci --workspace=packages/shared --workspace=packages/ai --workspace=packages/cricket-engine --workspace=packages/database --workspace=apps/simulator --include-workspace-root

COPY packages/shared ./packages/shared
COPY packages/cricket-engine ./packages/cricket-engine
COPY packages/ai ./packages/ai
COPY packages/database ./packages/database
COPY apps/simulator ./apps/simulator

RUN npx prisma generate --schema=packages/database/prisma/schema.prisma \
 && npm run build -w @krikbuzz/shared \
 && npm run build -w @krikbuzz/cricket-engine \
 && npm run build -w @krikbuzz/ai \
 && npm run build -w @krikbuzz/database \
 && npm run build -w @krikbuzz/simulator

RUN npm prune --omit=dev

FROM node:22.14.0-alpine AS runtime
WORKDIR /app

RUN apk add --no-cache openssl

ENV NODE_ENV=production

COPY --from=builder --chown=node:node /app/package.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/packages/shared/package.json ./packages/shared/
COPY --from=builder --chown=node:node /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=node:node /app/packages/cricket-engine/package.json ./packages/cricket-engine/
COPY --from=builder --chown=node:node /app/packages/cricket-engine/dist ./packages/cricket-engine/dist
COPY --from=builder --chown=node:node /app/packages/database/package.json ./packages/database/
COPY --from=builder --chown=node:node /app/packages/database/dist ./packages/database/dist
COPY --from=builder --chown=node:node /app/packages/database/prisma ./packages/database/prisma
COPY --from=builder --chown=node:node /app/apps/simulator/package.json ./apps/simulator/
COPY --from=builder --chown=node:node /app/apps/simulator/dist ./apps/simulator/dist

USER node
CMD ["node", "apps/simulator/dist/index.js"]
