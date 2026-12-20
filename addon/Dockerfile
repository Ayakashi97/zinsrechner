# Plain Node image without s6-overlay, so config.yaml keeps the default init: true.
FROM node:26-alpine
WORKDIR /app
COPY server.mjs ./
COPY dist ./dist
ENV DATA_DIR=/data PORT=8099 NODE_ENV=production
EXPOSE 8099
CMD ["node", "server.mjs"]
