# deploy/Dockerfile
# Production build for MS - CRM (Pure Node.js 22 LTS + Hono)
# Target runtime memory footprint: ~80MB RSS

FROM node:22-bookworm-slim AS base
WORKDIR /app

# Install production dependencies in isolated layer
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source, scripts, and project config
COPY --chown=node:node src/ ./src/
COPY --chown=node:node scripts/ ./scripts/
COPY --chown=node:node jsconfig.json ./

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

USER node

CMD ["node", "scripts/docker-entrypoint.js"]
