package com.buy01.product;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

interface Products extends MongoRepository<Product, String> {
    List<Product> findAllByOrderByCreatedAtDesc();
    List<Product> findByUserIdOrderByCreatedAtDesc(String userId);
    Optional<Product> findByIdAndUserId(String id, String userId);
    boolean existsByUserId(String userId);
}
