FROM node:24.22.3-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build
WORKDIR /app
RUN npm install --global pnpm@12.15.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm build && pnpm prune --prod --ignore-scripts

FROM node:24.22.3-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules/ws node_modules/ws
COPY --from=build /app/node_modules/zod node_modules/zod
COPY --from=build /app/shared shared
COPY --from=build /app/server server
COPY --from=build /app/dist dist
USER node
ENV HOST=0.0.0.0 PORT=8787 ALLOWED_ORIGINS=
CMD ["node", "server/main.ts"]
