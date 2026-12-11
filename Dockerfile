FROM node:22.23.5-bookworm-slim AS frontend
WORKDIR /project/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM maven:3.9.11-eclipse-temurin-21 AS backend
WORKDIR /project
COPY backend/ backend/
COPY --from=frontend /project/frontend/dist/ frontend/dist/
RUN --mount=type=cache,target=/root/.m2 mvn -B -f backend/pom.xml package

FROM eclipse-temurin:21-jre
ARG SERVICE
WORKDIR /app
COPY --from=backend /project/backend/${SERVICE}/target/${SERVICE}-1.0.0.jar /app/service.jar
COPY scripts/container-start.sh /app/start.sh
USER 10001:10001
ENTRYPOINT ["/app/start.sh"]
