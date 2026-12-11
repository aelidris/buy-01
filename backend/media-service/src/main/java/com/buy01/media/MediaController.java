package com.buy01.media;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.context.request.WebRequest;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@RestController
class MediaController {
    private final MediaRecords records;
    private final ObjectStorage storage;
    private final ImageValidation validation;
    private final RestClient services;

    MediaController(MediaRecords records, ObjectStorage storage, ImageValidation validation,
                    RestClient.Builder services) {
        this.records = records;
        this.storage = storage;
        this.validation = validation;
        this.services = services.build();
    }

    @PostMapping(path = "/media/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    ImageView upload(@RequestParam String productId, @RequestParam("file") MultipartFile file,
                     @AuthenticationPrincipal Jwt jwt) throws IOException {
        services.get().uri("https://product-service/internal/products/{id}/owner", productId)
                .headers(headers -> headers.setBearerAuth(jwt.getTokenValue()))
                .retrieve().onStatus(code -> code.value() == 404, (request, response) -> {
                    throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found.");
                }).toBodilessEntity();
        return store(file, jwt.getSubject(), productId);
    }

    @PostMapping(path = "/internal/media/avatars", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    ImageView uploadAvatar(@RequestParam("file") MultipartFile file, @AuthenticationPrincipal Jwt jwt)
            throws IOException {
        return store(file, jwt.getSubject(), null);
    }

    @GetMapping("/media/images/{id}")
    ResponseEntity<byte[]> download(@PathVariable String id, WebRequest request) {
        var media = records.findById(id).orElseThrow(MediaController::notFound);
        if (media.productId() == null) {
            requireVisible("https://user-service/internal/users/{id}/avatar/{url}", media.ownerId(), id);
        } else {
            requireVisible("https://product-service/internal/products/{id}/exists", media.productId());
        }
        String etag = "\"" + media.id() + "\"";
        var cache = CacheControl.noCache().cachePublic();
        if (request.checkNotModified(etag)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).cacheControl(cache).eTag(etag).build();
        }
        byte[] bytes = storage.get(media);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(media.contentType()))
                .contentLength(bytes.length).cacheControl(cache).eTag(etag).body(bytes);
    }

    @DeleteMapping("/media/images/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id, @AuthenticationPrincipal Jwt jwt) {
        var media = records.findByIdAndOwnerId(id, jwt.getSubject()).orElseThrow(MediaController::notFound);
        if (media.productId() == null) {
            throw notFound();
        }
        storage.delete(media);
        records.delete(media);
    }

    @PostMapping("/internal/media/product-images")
    Map<String, List<String>> productImages(@RequestBody List<String> productIds) {
        return records.findByProductIdInOrderByCreatedAtAsc(productIds).stream().collect(
                Collectors.groupingBy(Media::productId, Collectors.mapping(Media::url, Collectors.toList())));
    }

    private ImageView store(MultipartFile file, String ownerId, String productId) throws IOException {
        var image = validation.validate(file);
        String id = UUID.randomUUID().toString();
        var media = new Media(id, id, image.contentType(), ownerId, productId, Instant.now());
        storage.put(media, image.bytes());
        try {
            records.insert(media);
        } catch (RuntimeException exception) {
            try {
                storage.delete(media);
            } catch (ResponseStatusException cleanupFailure) {
                exception.addSuppressed(cleanupFailure);
            }
            throw exception;
        }
        return new ImageView(media.id(), media.url(), media.productId(), media.contentType());
    }

    private void requireVisible(String path, Object... args) {
        services.get().uri(path, args).retrieve().onStatus(code -> code.value() == 404, (request, response) -> {
            throw notFound();
        }).toBodilessEntity();
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Image not found.");
    }

    record ImageView(String id, String url, String productId, String contentType) {}
}
