# Contexto de build: a RAIZ do monorepo (veja "context" no docker-compose.yml).

# ---------- Estágio 1: build ----------
FROM node:24.22.3-alpine3.23 AS build
WORKDIR /repo

COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
RUN npm ci --workspace=@encurtador/api --include-workspace-root

COPY apps/api apps/api
RUN npm run build --workspace=@encurtador/api

# ---------- Estágio 2: dependências de produção ----------
FROM node:24.22.3-alpine3.23 AS prod-deps
WORKDIR /repo

COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
RUN npm ci --workspace=@encurtador/api --include-workspace-root --omit=dev

# ---------- Estágio 3: runtime ----------
FROM node:24.22.3-alpine3.23 AS runtime
ENV NODE_ENV=production
WORKDIR /repo

COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=build /repo/apps/api/package.json ./apps/api/package.json
COPY --from=build /repo/apps/api/dist ./apps/api/dist
COPY --from=build /repo/apps/api/migrations ./apps/api/migrations

WORKDIR /repo/apps/api
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]