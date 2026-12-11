#!/usr/bin/env python3
"""Run the marketplace audit through the HTTPS gateway with fresh temporary accounts."""

import argparse
import binascii
import json
import ssl
import struct
import uuid
import zlib
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def png():
    def chunk(kind, data):
        checksum = binascii.crc32(kind + data)
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", checksum)

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\x00\x22\x52\x3e"))
            + chunk(b"IEND", b""))


def run(base, ca, allowed_origin):
    context = ssl.create_default_context(cafile=ca)
    test_id = uuid.uuid4().hex[:10]
    password = "Audit-password-" + test_id

    def request(method, path, expected, token=None, payload=None, headers=None):
        headers = dict(headers or {})
        if token:
            headers["Authorization"] = "Bearer " + token
        if isinstance(payload, dict):
            payload = json.dumps(payload).encode()
            headers["Content-Type"] = "application/json"

        req = Request(base + path, data=payload, headers=headers, method=method)
        try:
            response = urlopen(req, context=context, timeout=20)
        except HTTPError as error:
            response = error
        with response:
            body = response.read()
            if response.status != expected:
                raise AssertionError(f"{method} {path}: expected {expected}, got {response.status}: {body[:500]!r}")
            if "json" in response.headers.get("Content-Type", "") and body:
                body = json.loads(body)
            return body, response.headers

    def account(label, role):
        return {"email": f"{label}-{test_id}@example.com", "password": password, "name": label, "role": role}

    def register(user):
        profile, _ = request("POST", "/auth/register", 201, payload=user)
        assert set(profile) == {"id", "email", "name", "role", "avatar"}
        assert profile["role"] == user["role"]

    def login(user):
        data = {field: user[field] for field in ("email", "password")}
        session, headers = request("POST", "/auth/login", 200, payload=data)
        assert "no-store" in headers["Cache-Control"]
        assert session["user"]["role"] == user["role"]
        return session["token"]

    def upload(path, token, expected, data, mime, product_id=None, name="image.png"):
        boundary = uuid.uuid4().hex
        parts = []
        if product_id:
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="productId"\r\n\r\n{product_id}\r\n'.encode())
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\n'
            f'Content-Type: {mime}\r\n\r\n'.encode() + data + b"\r\n"
        )
        parts.append(f"--{boundary}--\r\n".encode())
        return request("POST", path, expected, token, b"".join(parts),
                       {"Content-Type": f"multipart/form-data; boundary={boundary}"})[0]

    for path in ("/actuator/health", "/health/user", "/health/product", "/health/media"):
        health, _ = request("GET", path, 200)
        assert health["status"] == "UP"
    for page in ("/", "/sign-in", "/sign-up", "/profile", "/seller"):
        content, _ = request("GET", page, 200)
        assert b"<app-root>" in content
    request("GET", "/internal/users/active", 401)
    print("Gateway, service health and Angular entry points")

    seller = account("seller", "SELLER")
    other = account("other", "SELLER")
    client = account("client", "CLIENT")
    request("POST", "/auth/register", 400, payload={**client, "role": "ADMIN"})
    for user in (seller, other, client):
        register(user)
    duplicate, _ = request("POST", "/auth/register", 409, payload={**seller, "email": seller["email"].upper()})
    assert "email" in duplicate["detail"].lower()
    request("POST", "/auth/login", 401, payload={"email": client["email"], "password": "wrong password"})
    seller_token, other_token, client_token = (login(user) for user in (seller, other, client))
    for token, user in ((seller_token, seller), (client_token, client)):
        profile, _ = request("GET", "/me", 200, token)
        assert profile["email"] == user["email"]
        update = {"name": "Updated " + user["name"], "email": user["email"]}
        updated, _ = request("PUT", "/me", 200, token, update)
        assert updated["name"] == update["name"]
    request("GET", "/me", 401)
    request("GET", "/products/mine", 403, client_token)
    request("GET", "/internal/users/active", 403, seller_token)
    print("Client and seller authentication, profile CRUD, duplicate email and route authorization")

    product_input = {"name": "Audit item " + test_id, "description": "Audit description", "price": 12.5, "quantity": 4}
    request("POST", "/products", 401, payload=product_input)
    request("POST", "/products", 403, client_token, product_input)
    validation, _ = request("POST", "/products", 400, seller_token, {**product_input, "price": 0, "quantity": -1})
    assert {"price", "quantity"} <= set(validation["errors"])
    request("POST", "/products", 400, seller_token, {**product_input, "quantity": 1.5})
    item, _ = request("POST", "/products", 201, seller_token, product_input)
    path = "/products/" + item["id"]
    catalog, _ = request("GET", "/products", 200)
    assert any(entry["id"] == item["id"] for entry in catalog)
    request("GET", path, 200)
    request("PUT", path, 404, other_token, product_input)
    request("DELETE", path, 404, other_token)
    updated, _ = request("PUT", path, 200, seller_token, {**product_input, "quantity": 2})
    assert updated["quantity"] == 2
    request("DELETE", "/me", 409, seller_token, {"password": password})
    print("Public product browsing, validation, ownership and seller-only writes")

    image = png()
    upload("/media/images", client_token, 403, image, "image/png", item["id"])
    upload("/media/images", other_token, 404, image, "image/png", item["id"])
    upload("/media/images", seller_token, 400, b"plain text", "image/png", item["id"])
    upload("/media/images", seller_token, 400, image, "application/octet-stream", item["id"])
    upload("/media/images", seller_token, 400, image, "image/png", item["id"], name="../image.png")
    upload("/media/images", seller_token, 400, image + bytes(2 * 1024 * 1024), "image/png", item["id"])
    uploaded = upload("/media/images", seller_token, 201, image, "image/png", item["id"])
    updated, _ = request("GET", path, 200)
    assert updated["imageUrls"] == [uploaded["url"]]
    downloaded, headers = request("GET", uploaded["url"], 200)
    assert downloaded == image and headers["Content-Type"] == "image/png"
    assert "public" in headers["Cache-Control"] and headers["ETag"]
    request("GET", uploaded["url"], 304, headers={"If-None-Match": headers["ETag"]})
    request("DELETE", uploaded["url"], 404, other_token)
    request("DELETE", uploaded["url"], 204, seller_token)
    request("GET", uploaded["url"], 404)
    updated, _ = request("GET", path, 200)
    assert updated["imageUrls"] == []
    image_on_deleted_product = upload("/media/images", seller_token, 201, image, "image/png", item["id"])
    request("DELETE", path, 204, seller_token)
    request("GET", path, 404)
    request("GET", image_on_deleted_product["url"], 404)
    print("Image upload, MIME and size limits, product association, cache revalidation and ownership")

    upload("/me/avatar", client_token, 403, image, "image/png")
    first_avatar = upload("/me/avatar", seller_token, 200, image, "image/png")["avatar"]
    request("GET", first_avatar, 200)
    second_avatar = upload("/me/avatar", seller_token, 200, image, "image/png")["avatar"]
    request("GET", first_avatar, 404)
    request("GET", second_avatar, 200)
    request("DELETE", "/me", 400, client_token, {"password": "wrong password"})
    for token in (seller_token, client_token, other_token):
        request("DELETE", "/me", 204, token, {"password": password})
        request("GET", "/me", 401, token)
    request("GET", second_avatar, 404)
    print("Seller avatar replacement, account deletion and JWT invalidation")

    request("OPTIONS", "/products", 403,
            headers={"Origin": "https://untrusted.example", "Access-Control-Request-Method": "GET"})
    request("OPTIONS", "/products", 200,
            headers={"Origin": base, "Access-Control-Request-Method": "GET"})
    if allowed_origin:
        _, cors = request("OPTIONS", "/products", 200,
                          headers={"Origin": allowed_origin, "Access-Control-Request-Method": "GET"})
        assert cors["Access-Control-Allow-Origin"] == allowed_origin
    print("HTTPS certificate verification and gateway CORS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="https://localhost:8443")
    parser.add_argument("--ca", default=str(Path(__file__).resolve().parents[1] / ".local/tls/ca.crt"))
    parser.add_argument("--origin", help="An additional HTTPS origin configured in ALLOWED_ORIGINS")
    args = parser.parse_args()
    run(args.base.rstrip("/"), args.ca, args.origin)
