#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

for command in openssl keytool; do
  command -v "$command" >/dev/null || { echo "Install $command before running setup." >&2; exit 1; }
done

umask 077
mkdir -p .local
if [[ -f .local/dev.env ]]; then
  echo "Local certificates and credentials already exist in .local."
  exit 0
fi

setup_dir=$(mktemp -d .local/setup.XXXXXX)
trap 'rm -rf "$setup_dir"' EXIT
mkdir "$setup_dir/tls"
tls_dir="$setup_dir/tls"
random_hex() { openssl rand -hex 24; }
tls_password=$(random_hex)

openssl req -x509 -newkey rsa:3072 -nodes -days 3650 -sha256 \
  -subj '/CN=Buy 01 Local CA' \
  -addext 'basicConstraints=critical,CA:TRUE' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -keyout "$setup_dir/ca.key" -out "$tls_dir/ca.crt" 2>/dev/null
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=localhost' \
  -keyout "$tls_dir/server.key" -out "$setup_dir/server.csr" 2>/dev/null
cat > "$setup_dir/extensions" <<'EXTENSIONS'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:localhost,DNS:discovery,DNS:gateway,DNS:user-service,DNS:product-service,DNS:media-service,DNS:mongo,DNS:object-storage,IP:127.0.0.1
EXTENSIONS
openssl x509 -req -sha256 -days 365 -in "$setup_dir/server.csr" -CA "$tls_dir/ca.crt" \
  -CAkey "$setup_dir/ca.key" -CAcreateserial -extfile "$setup_dir/extensions" \
  -out "$tls_dir/server.crt" 2>/dev/null
openssl pkcs12 -export -inkey "$tls_dir/server.key" -in "$tls_dir/server.crt" \
  -certfile "$tls_dir/ca.crt" -out "$tls_dir/server.p12" -password "pass:$tls_password"
keytool -importcert -noprompt -alias buy01-local -file "$tls_dir/ca.crt" \
  -keystore "$tls_dir/trust.p12" -storetype PKCS12 -storepass "$tls_password" >/dev/null 2>&1
cat "$tls_dir/server.key" "$tls_dir/server.crt" > "$tls_dir/mongo.pem"

# The private parent is restricted to the local owner. Files inside can be read by container UIDs.
chmod 700 .local
chmod 644 "$tls_dir/"*
cat > "$setup_dir/dev.env" <<SECRETS
TLS_PASSWORD=$tls_password
JWT_SECRET=$(openssl rand -base64 48)
MONGO_ROOT_PASSWORD=$(random_hex)
MONGO_USER_PASSWORD=$(random_hex)
MONGO_PRODUCT_PASSWORD=$(random_hex)
MONGO_MEDIA_PASSWORD=$(random_hex)
OBJECT_USER=buy01-media
OBJECT_PASSWORD=$(random_hex)
OBJECT_BUCKET=buy01-images
SECRETS
mv "$tls_dir" .local/tls
mv "$setup_dir/dev.env" .local/dev.env
echo "Local TLS certificates and credentials created in .local."
