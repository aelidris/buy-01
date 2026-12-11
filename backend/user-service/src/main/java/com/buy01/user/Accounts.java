package com.buy01.user;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Optional;

interface Accounts extends MongoRepository<Account, String> {
    Optional<Account> findByEmail(String email);
}
