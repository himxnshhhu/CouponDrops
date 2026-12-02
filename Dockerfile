# Coupon Drops — single container (Node.js API + static frontend + SQLite).
FROM node:24-alpine
WORKDIR /app
COPY server/package*.json server/
RUN cd server && npm ci --omit=dev
COPY client client
COPY docs docs
COPY server server
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/coupondrops.db SECRETS_FILE=/data/secrets.env
VOLUME ["/data"]
EXPOSE 3000
WORKDIR /app/server
CMD ["npm", "start"]
