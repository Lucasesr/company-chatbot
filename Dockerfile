FROM node:22-alpine
WORKDIR /app
ENV CI=1 NODE_ENV=production HOST=0.0.0.0
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile --prod
COPY shared ./shared
COPY server ./server
USER node
CMD ["node", "--import", "tsx", "server/src/main.ts"]
