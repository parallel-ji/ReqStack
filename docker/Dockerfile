FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y openssl ca-certificates && npm install -g pnpm@8.15.5
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/api-client/package.json packages/api-client/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && mkdir -p uploads && chown node uploads
USER node
CMD ["pnpm", "start"]
