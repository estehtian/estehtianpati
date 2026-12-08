# Multi-stage build: compile frontend and bundle the Express server.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
# Temporary compatibility mode: the current lockfile has optional peer-range conflicts.
RUN npm ci --legacy-peer-deps
COPY . .
RUN npm run build

# Runtime image contains production dependencies and compiled artifacts only.
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --legacy-peer-deps && npm cache clean --force
COPY --from=build --chown=node:node /app/server.js ./server.js
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/firebase-applet-config.json ./firebase-applet-config.json
ENV PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.js"]
