package com.buy01.media;

import io.minio.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;

@Component
class ObjectStorage implements HealthIndicator {
    private static final Logger LOG = LoggerFactory.getLogger(ObjectStorage.class);
    private final MinioClient client;
    private final String bucket;

    ObjectStorage(@Value("${OBJECT_URL:https://localhost:9000}") String endpoint,
                  @Value("${OBJECT_USER}") String username,
                  @Value("${OBJECT_PASSWORD}") String password,
                  @Value("${OBJECT_BUCKET:buy01-images}") String bucket) {
        this.client = MinioClient.builder().endpoint(endpoint).credentials(username, password).build();
        client.setTimeout(4_000, 6_000, 6_000);
        this.bucket = bucket;
    }

    @Override
    public Health health() {
        try {
            return bucketExists() ? Health.up().build() : Health.down().build();
        } catch (Exception exception) {
            return Health.down(exception).build();
        }
    }

    private boolean bucketExists() throws Exception {
        return client.bucketExists(BucketExistsArgs.builder().bucket(bucket).build());
    }

    void put(Media media, byte[] bytes) {
        try (var stream = new ByteArrayInputStream(bytes)) {
            client.putObject(PutObjectArgs.builder().bucket(bucket).object(media.imagePath())
                    .contentType(media.contentType()).stream(stream, bytes.length, -1).build());
        } catch (Exception exception) {
            throw storageFailure(exception);
        }
    }

    byte[] get(Media media) {
        try (var stream = client.getObject(GetObjectArgs.builder().bucket(bucket).object(media.imagePath()).build())) {
            return stream.readAllBytes();
        } catch (io.minio.errors.ErrorResponseException exception) {
            if ("NoSuchKey".equals(exception.errorResponse().code())) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Image not found.");
            }
            throw storageFailure(exception);
        } catch (Exception exception) {
            throw storageFailure(exception);
        }
    }

    void delete(Media media) {
        try {
            client.removeObject(RemoveObjectArgs.builder().bucket(bucket).object(media.imagePath()).build());
        } catch (Exception exception) {
            throw storageFailure(exception);
        }
    }

    private ResponseStatusException storageFailure(Exception cause) {
        LOG.error("Object storage request failed", cause);
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Image storage is unavailable. Try again shortly.");
    }
}
