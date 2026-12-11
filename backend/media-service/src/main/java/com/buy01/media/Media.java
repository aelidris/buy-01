package com.buy01.media;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document("media")
record Media(@Id String id, String imagePath, String contentType, String ownerId,
             @Indexed String productId, Instant createdAt) {
    String url() {
        return "/media/images/" + id;
    }
}
