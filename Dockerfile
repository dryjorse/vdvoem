# Сервер «Вдвоём». Собирается из корня монорепозитория.
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/mobile/package.json apps/mobile/
RUN pnpm install --frozen-lockfile --filter server... --filter @vdvoem/shared
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN pnpm --filter @vdvoem/shared build && pnpm --filter server build

FROM node:22-slim
ENV NODE_ENV=production MIGRATE_ON_START=true PORT=3000
WORKDIR /app
COPY --from=build /app /app
WORKDIR /app/apps/server
EXPOSE 3000
CMD ["node", "dist/main.js"]
