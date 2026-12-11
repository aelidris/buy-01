#!/bin/sh
set -eu
exec java -XX:MaxRAMPercentage=65 -XX:ActiveProcessorCount=2 \
  "-Djavax.net.ssl.trustStore=$TLS_DIR/trust.p12" \
  -Djavax.net.ssl.trustStoreType=PKCS12 \
  "-Djavax.net.ssl.trustStorePassword=$TLS_PASSWORD" \
  -jar /app/service.jar
