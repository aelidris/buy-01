package com.buy01.product;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import com.buy01.common.ServiceSecurity;
import com.buy01.common.ApiErrors;
import com.buy01.common.ServiceClients;
import org.springframework.context.annotation.Import;

@SpringBootApplication
@Import({ServiceSecurity.class, ApiErrors.class, ServiceClients.class})
public class ProductApplication {
    public static void main(String[] args) {
        SpringApplication.run(ProductApplication.class, args);
    }
}
