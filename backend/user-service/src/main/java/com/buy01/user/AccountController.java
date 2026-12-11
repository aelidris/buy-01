package com.buy01.user;

import com.buy01.common.ServiceSecurity;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.SecretKey;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;

@RestController
class AccountController {
    private final Accounts accounts;
    private final RestClient services;
    private final JwtEncoder encoder;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(12);
    private final String fallbackHash = passwords.encode("missing-account-placeholder");

    AccountController(Accounts accounts, RestClient.Builder services, SecretKey key) {
        this.accounts = accounts;
        this.services = services.build();
        this.encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
    }

    @PostMapping("/auth/register")
    @ResponseStatus(HttpStatus.CREATED)
    Profile register(@Valid @RequestBody Registration request) {
        checkPasswordLength(request.password());
        var account = new Account();
        account.name = request.name().strip();
        account.email = normalize(request.email());
        account.passwordHash = passwords.encode(request.password());
        account.role = request.role();
        return profile(save(account));
    }

    @PostMapping("/auth/login")
    ResponseEntity<Session> login(@Valid @RequestBody Login request) {
        checkPasswordLength(request.password());
        var account = accounts.findByEmail(normalize(request.email())).orElse(null);
        String hash = account == null ? fallbackHash : account.passwordHash;
        if (!passwords.matches(request.password(), hash) || account == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Email or password is incorrect.");
        }

        Instant now = Instant.now();
        Instant expiration = now.plus(60, ChronoUnit.MINUTES);
        var claims = JwtClaimsSet.builder().issuer(ServiceSecurity.ISSUER).subject(account.id)
                .issuedAt(now).expiresAt(expiration).claim("role", account.role.name()).build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        var token = encoder.encode(JwtEncoderParameters.from(header, claims));
        return ResponseEntity.ok().header("Cache-Control", "no-store")
                .body(new Session(token.getTokenValue(), expiration, profile(account)));
    }

    @GetMapping("/me")
    Profile me(@AuthenticationPrincipal Jwt jwt) {
        return profile(current(jwt));
    }

    @PutMapping("/me")
    Profile update(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ProfileUpdate request) {
        var account = current(jwt);
        String email = normalize(request.email());
        if (!account.email.equals(email)) {
            verifyPassword(account, request.currentPassword());
        }
        account.name = request.name().strip();
        account.email = email;
        return profile(save(account));
    }

    @DeleteMapping("/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody PasswordConfirmation request) {
        var account = current(jwt);
        verifyPassword(account, request.password());
        if (account.role == Account.Role.SELLER) {
            Boolean hasProducts = services.get().uri("https://product-service/internal/products/has-products")
                    .headers(headers -> headers.setBearerAuth(jwt.getTokenValue()))
                    .retrieve().body(Boolean.class);
            if (!Boolean.FALSE.equals(hasProducts)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Delete your products before deleting your account.");
            }
        }
        accounts.delete(account);
    }

    @PostMapping(path = "/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    Profile uploadAvatar(@AuthenticationPrincipal Jwt jwt, @RequestParam("file") MultipartFile file)
            throws IOException {
        var account = current(jwt);
        var body = new MultipartBodyBuilder();
        var part = body.part("file", new ByteArrayResource(file.getBytes()))
                .filename(file.getOriginalFilename() == null ? "" : file.getOriginalFilename());
        if (file.getContentType() != null) {
            part.header("Content-Type", file.getContentType());
        }
        var avatar = services.post().uri("https://media-service/internal/media/avatars")
                .headers(headers -> headers.setBearerAuth(jwt.getTokenValue()))
                .body(body.build()).retrieve()
                .onStatus(code -> code.value() == 400, (request, response) -> {
                    var problem = new com.fasterxml.jackson.databind.ObjectMapper()
                            .readTree(response.getBody());
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            problem.path("detail").asText("Choose a valid image up to 2 MB."));
                }).body(Avatar.class);
        account.avatar = avatar.url();
        return profile(save(account));
    }

    @GetMapping("/internal/users/active")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void active(@AuthenticationPrincipal Jwt jwt) {
        current(jwt);
    }

    @GetMapping("/internal/users/{id}/avatar/{imageId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void verifyAvatar(@PathVariable String id, @PathVariable String imageId) {
        var avatar = accounts.findById(id).map(account -> account.avatar);
        if (avatar.filter(url -> url.equals("/media/images/" + imageId)).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Image not found.");
        }
    }

    private Account current(Jwt jwt) {
        return accounts.findById(jwt.getSubject()).orElseThrow(
                () -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "This session is no longer active."));
    }

    private Account save(Account account) {
        try {
            return accounts.save(account);
        } catch (DuplicateKeyException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email already exists.");
        }
    }

    private void verifyPassword(Account account, String password) {
        if (password == null || password.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter your current password.");
        }
        checkPasswordLength(password);
        if (!passwords.matches(password, account.passwordHash)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect.");
        }
    }

    private static void checkPasswordLength(String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Passwords must be at most 72 UTF-8 bytes.");
        }
    }

    private static String normalize(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }

    private static Profile profile(Account account) {
        return new Profile(account.id, account.name, account.email, account.role, account.avatar);
    }

    record Registration(
            @NotBlank @Size(max = 100) String name,
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(min = 8, max = 72) String password,
            @NotNull Account.Role role) {}
    record Login(@NotBlank @Email @Size(max = 254) String email, @NotBlank @Size(max = 72) String password) {}
    record ProfileUpdate(@NotBlank @Size(max = 100) String name, @NotBlank @Email @Size(max = 254) String email,
                         @Size(max = 72) String currentPassword) {}
    record PasswordConfirmation(@NotBlank @Size(max = 72) String password) {}
    record Profile(String id, String name, String email, Account.Role role, String avatar) {}
    record Session(String token, Instant expiresAt, Profile user) {}
    record Avatar(String url) {}
}
