FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
RUN addgroup -S nodegroup && adduser -S nodeuser -G nodegroup
COPY --from=builder --chown=nodeuser:nodegroup /app/.next ./.next
COPY --from=builder --chown=nodeuser:nodegroup /app/public ./public
COPY --from=builder --chown=nodeuser:nodegroup /app/package*.json ./
COPY --from=builder --chown=nodeuser:nodegroup /app/server.ts ./server.ts
COPY --from=builder --chown=nodeuser:nodegroup /app/lib ./lib
COPY --from=builder --chown=nodeuser:nodegroup /app/models ./models
COPY --from=builder --chown=nodeuser:nodegroup /app/scripts/start.ts ./scripts/start.ts
COPY --from=builder --chown=nodeuser:nodegroup /app/node_modules ./node_modules
USER nodeuser
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm","start"]
