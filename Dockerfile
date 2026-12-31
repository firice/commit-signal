FROM node:22-alpine AS build

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN npm install --global pnpm@9.15.5
RUN pnpm install --frozen-lockfile
COPY . .
ARG VITE_BASE=./
ARG VITE_REPO_URL=https://github.com/firice/commit-signal
ENV VITE_BASE=${VITE_BASE}
ENV VITE_REPO_URL=${VITE_REPO_URL}
RUN pnpm build

FROM nginx:1.27-alpine

LABEL org.opencontainers.image.licenses="LicenseRef-MITNC-1.1"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY LICENSE /usr/share/nginx/html/LICENSE
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
