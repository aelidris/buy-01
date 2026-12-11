package com.buy01.user;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.util.UUID;

@Document("users")
class Account {
    enum Role { CLIENT, SELLER }

    @Id
    String id = UUID.randomUUID().toString();
    @Version
    Long version;
    String name;
    @Indexed(unique = true)
    String email;
    String passwordHash;
    Role role;
    String avatar;
}
