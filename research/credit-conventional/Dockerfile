FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY finance.mjs service.mjs server.mjs ./
COPY public ./public
EXPOSE 8080
CMD ["node","server.mjs"]
