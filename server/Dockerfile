FROM node:20-alpine

WORKDIR /app

# Install production dependencies reproducibly
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy server source
COPY . .

ENV NODE_ENV=production
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "index.js"]
