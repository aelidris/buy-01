package com.buy01.product;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.data.mongodb.core.mapping.Field;
import org.springframework.data.mongodb.core.mapping.FieldType;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Document("products")
class Product {
    @Id
    String id = UUID.randomUUID().toString();
    @Version
    Long version;
    String name;
    String description;
    @Field(targetType = FieldType.DECIMAL128)
    BigDecimal price;
    int quantity;
    @Indexed
    String userId;
    Instant createdAt = Instant.now();
}
