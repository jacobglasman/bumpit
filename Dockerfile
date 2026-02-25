FROM node:20-bookworm-slim

WORKDIR /app/server

COPY server/package*.json ./
RUN npm ci --omit=dev

COPY server ./
COPY index.html /app/index.html
COPY styles.css /app/styles.css
COPY app.js /app/app.js
COPY apple-picker.html /app/apple-picker.html
COPY apple-picker.js /app/apple-picker.js

ENV NODE_ENV=production
ENV PORT=4173
ENV DB_PATH=/data/bumpit.db

EXPOSE 4173

CMD ["node", "server.js"]
