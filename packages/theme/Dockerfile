FROM node:24.23.0-alpine AS build-stage

WORKDIR /app

COPY . .

RUN \
    npm i -g pnpm@12.18.0 && \
    pnpm install --frozen-lockfile --prod=false && \
    # TODO: use pnpm build script which does typescript check
    pnpm --filter="@logchimp/theme" exec pnpm vite build;

FROM caddy:latest

WORKDIR /app

COPY ./packages/theme/Caddyfile ./Caddyfile

RUN caddy fmt Caddyfile --overwrite

COPY --from=build-stage /app/packages/theme/dist ./dist

ARG LOGCHIMP_VERSION=""
ENV LOGCHIMP_VERSION=$LOGCHIMP_VERSION

# Inject app env
COPY --from=build-stage /app/packages/theme/inject-app-env.sh .
RUN chmod +x /app/inject-app-env.sh
ENTRYPOINT [ "/app/inject-app-env.sh" ]

# Expose the port the app runs on
EXPOSE 3000

CMD ["caddy", "run", "--config", "Caddyfile", "--adapter", "caddyfile"]
