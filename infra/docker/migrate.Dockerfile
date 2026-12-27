FROM node:22.14.0-alpine AS builder
WORKDIR /app

RUN apk add --no-cache openssl

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/cricket-engine/package.json ./packages/cricket-engine/
COPY packages/ai/package.json ./packages/ai/
COPY packages/database/package.json ./packages/database/

RUN npm ci --workspace=packages/shared --workspace=packages/ai --workspace=packages/cricket-engine --workspace=packages/database --include-workspace-root

COPY packages/shared ./packages/shared
COPY packages/cricket-engine ./packages/cricket-engine
COPY packages/ai ./packages/ai
COPY packages/database ./packages/database

RUN npx prisma generate --schema=packages/database/prisma/schema.prisma \
 && npm run build -w @krikbuzz/shared \
 && npm run build -w @krikbuzz/cricket-engine \
 && npm run build -w @krikbuzz/ai \
 && npm run build -w @krikbuzz/database

FROM node:22.14.0-alpine AS runtime
WORKDIR /app

RUN apk add --no-cache openssl

ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared ./packages/shared
COPY --from=builder /app/packages/cricket-engine ./packages/cricket-engine
COPY --from=builder /app/packages/database ./packages/database

CMD ["sh", "-c", "npx prisma migrate deploy --schema=packages/database/prisma/schema.prisma && npx tsx packages/database/prisma/seed.ts"]
