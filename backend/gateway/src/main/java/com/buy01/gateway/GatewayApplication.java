package com.buy01.gateway;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.gateway.route.RouteLocator;
import org.springframework.cloud.gateway.route.builder.RouteLocatorBuilder;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class GatewayApplication {
    public static void main(String[] args) {
        SpringApplication.run(GatewayApplication.class, args);
    }

    @Bean
    RouteLocator apiRoutes(RouteLocatorBuilder builder) {
        return builder.routes()
                .route("user-api", route -> route.path("/auth/register", "/auth/login", "/me", "/me/avatar")
                        .uri("lb://user-service"))
                .route("product-api", route -> route.path("/products", "/products/{id}")
                        .uri("lb://product-service"))
                .route("media-api", route -> route.path("/media/images", "/media/images/{id}")
                        .uri("lb://media-service"))
                .route("user-health", route -> route.path("/health/user")
                        .filters(filters -> filters.setPath("/actuator/health"))
                        .uri("lb://user-service"))
                .route("product-health", route -> route.path("/health/product")
                        .filters(filters -> filters.setPath("/actuator/health"))
                        .uri("lb://product-service"))
                .route("media-health", route -> route.path("/health/media")
                        .filters(filters -> filters.setPath("/actuator/health"))
                        .uri("lb://media-service"))
                .build();
    }
}
