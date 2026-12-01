FROM node:22.13-bookworm-slim

WORKDIR /app

COPY server/package*.json ./server/
RUN npm install --prefix server --omit=dev

COPY --chown=node:node . /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV FORGE_DATA_DIR=/data

RUN mkdir -p /data && chown -R node:node /data /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/server.js"]
