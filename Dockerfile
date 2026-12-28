FROM node:24-slim

WORKDIR /app

# Copy application files (no npm install needed — zero external dependencies)
COPY package.json server.js ./
COPY lib ./lib
COPY public ./public

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV DATA_DIR=/data

RUN mkdir -p /data/uploads

VOLUME ["/data"]
EXPOSE 3000

CMD ["node", "server.js"]
