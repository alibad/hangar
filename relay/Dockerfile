FROM node:22-alpine
WORKDIR /srv
COPY server.cjs ./
COPY web ./web
USER node
ENV HANGAR_RELAY_BIND=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["node", "server.cjs"]
