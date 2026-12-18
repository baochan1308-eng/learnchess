FROM node:22-alpine

WORKDIR /app

# Copy lightweight runtime source (zero npm dependencies!)
COPY package.json ./
COPY reconstructed/tcn.js ./reconstructed/tcn.js
COPY viewer/server.js viewer/diamond-engine-pool.js ./viewer/
COPY scripts/setup-assets.js ./scripts/setup-assets.js
COPY app/ ./app/

# Auto-fetch any missing WASM engines or eco.json if building from a clean GitHub clone
RUN node scripts/setup-assets.js

ENV HOST=0.0.0.0
ENV PORT=4321

EXPOSE 4321

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4321/api/health || exit 1

CMD ["node", "viewer/server.js"]
