package com.buy01.product;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@RestController
class ProductController {
    private final Products products;
    private final RestClient media;

    ProductController(Products products, RestClient.Builder services) {
        this.products = products;
        media = services.baseUrl("https://media-service").build();
    }

    @GetMapping("/products")
    List<ProductView> list() {
        return views(products.findAllByOrderByCreatedAtDesc());
    }

    @GetMapping("/products/mine")
    List<ProductView> mine(@AuthenticationPrincipal Jwt jwt) {
        return views(products.findByUserIdOrderByCreatedAtDesc(jwt.getSubject()));
    }

    @GetMapping("/products/{id}")
    ProductView get(@PathVariable String id) {
        var product = products.findById(id).orElseThrow(ProductController::notFound);
        return view(product, images(List.of(product)));
    }

    @PostMapping("/products")
    @ResponseStatus(HttpStatus.CREATED)
    ProductView create(@Valid @RequestBody ProductInput input, @AuthenticationPrincipal Jwt jwt) {
        var product = new Product();
        product.userId = jwt.getSubject();
        apply(product, input);
        return view(products.save(product), Map.of());
    }

    @PutMapping("/products/{id}")
    ProductView update(@PathVariable String id, @Valid @RequestBody ProductInput input,
                       @AuthenticationPrincipal Jwt jwt) {
        var product = owned(id, jwt);
        var imageUrls = images(List.of(product));
        apply(product, input);
        return view(products.save(product), imageUrls);
    }

    @DeleteMapping("/products/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id, @AuthenticationPrincipal Jwt jwt) {
        products.delete(owned(id, jwt));
    }

    @GetMapping("/internal/products/{id}/owner")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void verifyOwner(@PathVariable String id, @AuthenticationPrincipal Jwt jwt) {
        owned(id, jwt);
    }

    @GetMapping("/internal/products/{id}/exists")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void verifyExists(@PathVariable String id) {
        if (!products.existsById(id)) {
            throw notFound();
        }
    }

    @GetMapping("/internal/products/has-products")
    boolean hasProducts(@AuthenticationPrincipal Jwt jwt) {
        return products.existsByUserId(jwt.getSubject());
    }

    private Product owned(String id, Jwt jwt) {
        return products.findByIdAndUserId(id, jwt.getSubject()).orElseThrow(ProductController::notFound);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found.");
    }

    private List<ProductView> views(List<Product> records) {
        var images = images(records);
        return records.stream().map(product -> view(product, images)).toList();
    }

    private Map<String, List<String>> images(List<Product> records) {
        if (records.isEmpty()) {
            return Map.of();
        }
        return media.post().uri("/internal/media/product-images")
                .body(records.stream().map(product -> product.id).toList())
                .retrieve().body(new ParameterizedTypeReference<>() {});
    }

    private static void apply(Product product, ProductInput input) {
        product.name = input.name().strip();
        product.description = input.description().strip();
        product.price = input.price();
        product.quantity = input.quantity();
    }

    private static ProductView view(Product product, Map<String, List<String>> images) {
        return new ProductView(product.id, product.name, product.description, product.price,
                product.quantity, images.getOrDefault(product.id, List.of()));
    }

    record ProductInput(
            @NotBlank @Size(max = 120) String name,
            @NotBlank @Size(max = 2000) String description,
            @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 2) BigDecimal price,
            @NotNull @PositiveOrZero Integer quantity) {}
    record ProductView(String id, String name, String description, BigDecimal price, int quantity,
                       List<String> imageUrls) {}
}
