# Etapa 1: compila con todas las dependencias (incluye las de desarrollo).
FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Etapa 2: imagen final, solo dist/ y dependencias de producción.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
EXPOSE 3000
# Aplica las migraciones pendientes antes de arrancar (synchronize está en false).
CMD ["sh", "-c", "npm run migration:run:prod && node dist/main"]
