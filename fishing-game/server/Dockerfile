# 모여라 낚시의 섬 — 멀티 서버 컨테이너 (Fly.io / Railway / Docker 공용)
#   docker build -t fishing-island-server fishing-game/server
#   docker run -p 8080:8080 -v fishing-data:/data fishing-island-server
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY . .

RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1 || exit 1

# Node 가 SIGTERM 을 직접 받아 우아한 종료(거래 복구 → 저장 → 종료)를 수행
CMD ["node", "server.js"]
