# Buy 01

Buy 01 is a marketplace where visitors and clients can browse products. Sellers can publish and edit their own listings, manage product images, and upload a profile avatar.

## Run locally

Install Docker with the Compose plugin, OpenSSL, curl, and Java's `keytool`. Start the stack from the repository root.

```bash
./scripts/run.sh
```

The first run generates a local certificate authority and credentials in `.local/`, builds the Angular and Spring Boot applications, and starts the stack. When the health endpoints are ready, trust `.local/tls/ca.crt` in your browser and open [https://localhost:8443](https://localhost:8443). The CA is for local development. Postman can use the same CA in its certificate settings.

```bash
curl --cacert .local/tls/ca.crt https://localhost:8443/actuator/health
curl --cacert .local/tls/ca.crt https://localhost:8443/health/user
curl --cacert .local/tls/ca.crt https://localhost:8443/health/product
curl --cacert .local/tls/ca.crt https://localhost:8443/health/media

docker compose --env-file .local/dev.env ps
docker compose --env-file .local/dev.env logs -f
docker compose --env-file .local/dev.env down
```

Stopping the stack preserves the MongoDB and object-storage volumes. Keep `.local/dev.env` alongside those volumes because it contains the credentials used to initialize them.

### Build from source

Use Java 21, Maven, and Node 22.22.3 or newer in the Node 22 line.

```bash
npm ci --prefix frontend
npm run build --prefix frontend
mvn -f backend/pom.xml clean package
```

Build Angular first so Maven bundles its browser output into the Gateway JAR. Build artifacts remain in each module’s `target/` directory.

## Services and data

| Component | Runtime | Responsibility |
| --- | --- | --- |
| Gateway | Spring Cloud Gateway | Serves Angular, routes external API requests through Eureka, validates JWTs and account status, and applies CORS |
| Discovery | Netflix Eureka | Registers the internal service instances and provides their HTTPS addresses |
| User | Spring Boot and MongoDB | Registration, login, profiles, roles, and avatar delegation |
| Product | Spring Boot and MongoDB | Public catalog, seller-owned products, prices, and stock quantities |
| Media | Spring Boot, MongoDB, and SeaweedFS S3 | Image validation, ownership, product associations, storage, and downloads |

Each application exposes `/actuator/health`. The three business-service health endpoints are also available through the Gateway. Only the Gateway is published to the host. Browser and service traffic use HTTPS, the MongoDB connection uses TLS, and the media service accesses the private S3 bucket over HTTPS.

A product stores its seller’s ID. A media record stores its owner, object key, and product ID if the image belongs to a product. The product API assembles `imageUrls[]` from the media records. Uploading a product image attaches it automatically, and removing that image deletes the attachment. Product deletion makes its associated images unavailable. Replacing an avatar makes the previous URL unavailable. Removing an image in the seller’s image manager deletes the stored object. Deleting a product or replacing an avatar can leave an inaccessible object in the private bucket.

## API

Send JSON for accounts and products. Use `Authorization: Bearer <token>` on protected endpoints. Sign-in returns `token`, `expiresAt`, and `user`. Tokens expire after one hour.

| Method and path | Access | Request |
| --- | --- | --- |
| `POST /auth/register` | Public | `name`, `email`, `password`, `role` (`CLIENT` or `SELLER`) |
| `POST /auth/login` | Public | `email`, `password` |
| `GET /me` | Signed in | Read your profile |
| `PUT /me` | Signed in | `name`, `email`, and `currentPassword` when changing email |
| `DELETE /me` | Signed in | `password`. Sellers first remove their listings |
| `POST /me/avatar` | Seller | Multipart `file` |
| `GET /products`, `GET /products/{id}` | Public | Read the catalog or a product |
| `GET /products/mine` | Seller | List your products |
| `POST /products`, `PUT /products/{id}` | Seller, owner for edits | `name`, `description`, `price`, `quantity` |
| `DELETE /products/{id}` | Seller, owner | Delete your product |
| `POST /media/images` | Seller, product owner | Multipart `productId` and `file` |
| `GET /media/images/{id}` | Public | Download an active image. Supports ETag revalidation |
| `DELETE /media/images/{id}` | Seller, image owner | Delete a product image |

Prices are positive USD amounts with up to two decimal places. Stock is a non-negative integer. Image uploads accept JPEG, PNG, GIF, WebP, and BMP. The media service checks the declared MIME type against the decoded image, validates the filename, and enforces the 2 MB (2,097,152-byte) limit.

The API returns `400` for invalid input, `401` for an invalid or missing session, `403` for the wrong role, `404` for missing or unowned resources, `409` for duplicate email and conflicting account or update operations, and `503` when a dependency is unavailable. Validation responses include a description and field errors when applicable.

Passwords use salted BCrypt hashes. Clients receive only the profile fields shown in the application. The Gateway accepts the same-origin browser application by default. Set `ALLOWED_ORIGINS` to a comma-separated list of trusted HTTPS origins to enable cross-origin access.

## Audit walkthrough

Run `./scripts/smoke-test.py` with Python 3 after the health checks succeed. It verifies certificate trust, the API, and the Angular entry points using disposable client and seller accounts.

For the browser audit, create a client and two sellers. Use the first seller’s dashboard to create a product, upload and preview an image, and edit the price or stock. Open the separate **Images** page to remove the image. Check the catalog from the client account and while signed out. Confirm the client and second seller cannot modify the first seller’s listing. In **Profile**, update each role’s name and replace the seller’s avatar. Try a duplicate email, a text file renamed to PNG, and an image over 2 MB to check validation feedback.
