# Etapa 1: compila Next.js.
FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# NEXT_PUBLIC_API_URL se escribe dentro del JavaScript al compilar, por eso
# va como argumento de build y no como variable al arrancar. Es la URL que
# usa el NAVEGADOR, así que apunta a localhost:3000 y no a "api".
ARG NEXT_PUBLIC_API_URL=http://localhost:3000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN npm run build

# Etapa 2: imagen final con lo necesario para "next start".
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.ts ./
EXPOSE 3001
CMD ["npx", "next", "start", "-p", "3001"]
