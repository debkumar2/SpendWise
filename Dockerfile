FROM node:24-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/backend/package.json apps/backend/tsconfig.json apps/backend/prisma7.config.ts ./apps/backend/

RUN npm ci --workspace=@spendwise/shared --workspace=@spendwise/backend --include-workspace-root

COPY packages/shared/src ./packages/shared/src
COPY apps/backend/src ./apps/backend/src
COPY apps/backend/prisma ./apps/backend/prisma

RUN npm run build

WORKDIR /app/apps/backend

ENV NODE_ENV=production
EXPOSE 4000

CMD ["sh", "-c", "npx --no-install prisma migrate deploy --config prisma7.config.ts && exec node dist/server.js"]
