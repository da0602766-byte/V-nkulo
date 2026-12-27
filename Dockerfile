FROM node:24-bookworm
WORKDIR /app
RUN chown node:node /app
COPY --chown=node:node . .
USER node
ENV CI=true WRANGLER_WRITE_LOGS=false SITES_BUILD_TIMEOUT=10m
RUN npm run install:ci && npm run build && node --test deploy/hostinger/*.test.mjs
EXPOSE 4175
CMD ["node","deploy/hostinger/production.mjs"]
