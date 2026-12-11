package com.buy01.media;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

interface MediaRecords extends MongoRepository<Media, String> {
    List<Media> findByProductIdInOrderByCreatedAtAsc(Collection<String> productIds);
    Optional<Media> findByIdAndOwnerId(String id, String ownerId);
}
