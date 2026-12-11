package com.buy01.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusReactiveJwtDecoder;
import org.springframework.security.oauth2.jwt.ReactiveJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.security.web.server.context.NoOpServerSecurityContextRepository;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.reactive.UrlBasedCorsConfigurationSource;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;

@Configuration
class GatewaySecurity {
    @Bean
    ReactiveJwtDecoder jwtDecoder(@Value("${JWT_SECRET}") String secret) {
        byte[] bytes = Base64.getDecoder().decode(secret);
        if (bytes.length < 32) {
            throw new IllegalArgumentException("JWT_SECRET must contain at least 32 bytes.");
        }
        var decoder = NimbusReactiveJwtDecoder.withSecretKey(new SecretKeySpec(bytes, "HmacSHA256")).build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer("buy01"));
        return decoder;
    }

    @Bean
    @LoadBalanced
    WebClient.Builder serviceClient() {
        return WebClient.builder();
    }

    @Bean
    SecurityWebFilterChain gatewayFilter(ServerHttpSecurity http, WebClient.Builder services,
                                        @Value("${ALLOWED_ORIGINS:https://localhost:8443}") String allowedOrigins) {
        var originConfig = new CorsConfiguration();
        originConfig.setAllowedOrigins(Arrays.stream(allowedOrigins.split(",")).map(String::strip).toList());
        originConfig.setAllowedMethods(List.of("GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"));
        originConfig.setAllowedHeaders(List.of("Authorization", "Content-Type", "If-None-Match"));
        originConfig.setExposedHeaders(List.of("ETag"));
        originConfig.setMaxAge(600L);
        var cors = new UrlBasedCorsConfigurationSource();
        cors.registerCorsConfiguration("/**", originConfig);

        var roles = new JwtGrantedAuthoritiesConverter();
        roles.setAuthoritiesClaimName("role");
        roles.setAuthorityPrefix("ROLE_");
        var converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(roles);
        var users = services.baseUrl("https://user-service").build();

        return http.csrf(ServerHttpSecurity.CsrfSpec::disable)
                .securityContextRepository(NoOpServerSecurityContextRepository.getInstance())
                .cors(config -> config.configurationSource(cors))
                .headers(headers -> headers.contentSecurityPolicy(csp -> csp.policyDirectives(
                        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; "
                                + "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'")))
                .authorizeExchange(auth -> auth
                        .pathMatchers("/internal/**").denyAll()
                        .pathMatchers(HttpMethod.POST, "/auth/register", "/auth/login").permitAll()
                        .pathMatchers(HttpMethod.GET, "/products/mine").hasRole("SELLER")
                        .pathMatchers(HttpMethod.HEAD, "/products/mine").hasRole("SELLER")
                        .pathMatchers(HttpMethod.GET, "/products", "/products/*", "/media/images/*").permitAll()
                        .pathMatchers(HttpMethod.HEAD, "/products", "/products/*", "/media/images/*").permitAll()
                        .pathMatchers("/products/**", "/media/images/**", "/me/avatar").hasRole("SELLER")
                        .pathMatchers("/me").authenticated()
                        .pathMatchers(HttpMethod.GET, "/**").permitAll()
                        .pathMatchers(HttpMethod.HEAD, "/**").permitAll()
                        .anyExchange().denyAll())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((exchange, error) ->
                                failure(exchange, HttpStatus.UNAUTHORIZED, "Sign in to continue."))
                        .accessDeniedHandler((exchange, error) ->
                                failure(exchange, HttpStatus.FORBIDDEN, "You do not have access to this action.")))
                .oauth2ResourceServer(oauth -> oauth
                        .authenticationEntryPoint((exchange, error) -> {
                            if (error instanceof AuthenticationServiceException) {
                                return failure(exchange, HttpStatus.SERVICE_UNAVAILABLE,
                                        "The account service is unavailable.");
                            }
                            return failure(exchange, HttpStatus.UNAUTHORIZED, "Sign in to continue.");
                        })
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(token -> users.get()
                                .uri("/internal/users/active")
                                .headers(headers -> headers.setBearerAuth(token.getTokenValue()))
                                .exchangeToMono(response -> Mono.just(response.statusCode().value()))
                                .timeout(Duration.ofSeconds(6))
                                .onErrorReturn(503)
                                .flatMap(status -> switch (status) {
                                    case 204 -> Mono.just(converter.convert(token));
                                    case 401 -> Mono.error(new OAuth2AuthenticationException("invalid_token"));
                                    default -> Mono.error(new AuthenticationServiceException(
                                            "The account service is unavailable."));
                                }))))
                .build();
    }

    private static Mono<Void> failure(ServerWebExchange exchange, HttpStatus status, String detail) {
        var response = exchange.getResponse();
        response.setStatusCode(status);
        response.getHeaders().setContentType(MediaType.APPLICATION_PROBLEM_JSON);
        if (status == HttpStatus.UNAUTHORIZED) {
            response.getHeaders().set(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
        }
        byte[] body = ("{\"status\":" + status.value() + ",\"detail\":\"" + detail + "\"}")
                .getBytes(StandardCharsets.UTF_8);
        return response.writeWith(Mono.just(response.bufferFactory().wrap(body)));
    }

}
