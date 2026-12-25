# One image for the whole app: the API server, which also serves the built web app.
FROM node:22-slim AS base
RUN npm install -g pnpm@12.29.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/mcp/package.json apps/mcp/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS runtime
ENV NODE_ENV=production
RUN pnpm install --frozen-lockfile --prod --filter @vocab-coach/api
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist
COPY db/migrations db/migrations
ENV WEB_DIST=/app/apps/web/dist MIGRATIONS_DIR=/app/db/migrations
USER node
WORKDIR /app/apps/api
# Apply new migrations, then start. `exec` lets the server receive the host's stop signal.
CMD ["sh", "-c", "node dist/migrate.js && exec node dist/index.js"]
