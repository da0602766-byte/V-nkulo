FROM node:24-bookworm
WORKDIR /app
RUN chown node:node /app
COPY --chown=node:node . .
USER node
ENV CI=true WRANGLER_WRITE_LOGS=false SITES_BUILD_TIMEOUT=10m
RUN npm run install:ci && npm run build && node --test --test-concurrency=2 deploy/hostinger/*.test.mjs tests/*drive*.test.mjs tests/*google*.test.mjs tests/file-saving.test.mjs tests/media-recovery.test.mjs tests/tenant-isolation-guard.test.mjs
EXPOSE 4175
CMD ["node","deploy/hostinger/production.mjs"]
