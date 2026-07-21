FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# tzdata so the TZ env resolves (Alpine ships no zoneinfo) — keeps "today"/timestamps in local time
RUN apk add --no-cache tzdata

# Install production dependencies only
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy only what the app needs at runtime
COPY src ./src
COPY public ./public

# Writable directory for the SQLite database (mounted as a volume), then drop root
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node

ENV DB_PATH=/app/data/data.sqlite
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "src/server.js"]
