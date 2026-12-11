package com.buy01.media;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.Map;

@Component
class ImageValidation {
    private static final long MAX_BYTES = 2L * 1024 * 1024;
    private static final long MAX_PIXELS = 25_000_000;
    private static final Map<String, String> CONTENT_TYPES = Map.of(
            "jpeg", "image/jpeg", "png", "image/png", "gif", "image/gif", "webp", "image/webp", "bmp", "image/bmp");

    ValidatedImage validate(MultipartFile file) throws IOException {
        if (file.isEmpty() || file.getSize() > MAX_BYTES) {
            throw invalid("Choose a non-empty image up to 2 MB.");
        }

        String name = file.getOriginalFilename();
        if (name == null || name.isBlank() || name.length() > 255 || name.contains("/") || name.contains("\\")
                || name.equals(".") || name.equals("..") || name.chars().anyMatch(Character::isISOControl)) {
            throw invalid("The image filename is invalid.");
        }

        byte[] bytes = file.getBytes();
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw invalid("Choose a valid JPEG, PNG, GIF, WebP, or BMP image.");
            }
            var reader = readers.next();
            try {
                String contentType = CONTENT_TYPES.get(reader.getFormatName().toLowerCase(Locale.ROOT));
                if (contentType == null || !contentType.equalsIgnoreCase(file.getContentType())) {
                    throw invalid("The image contents do not match the file type. Use JPEG, PNG, GIF, WebP, or BMP.");
                }
                reader.setInput(input, true, true);
                if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS) {
                    throw invalid("Image dimensions must be at most 25 megapixels.");
                }
                reader.read(0);
                return new ValidatedImage(bytes, contentType);
            } finally {
                reader.dispose();
            }
        } catch (IOException | IndexOutOfBoundsException | IllegalArgumentException exception) {
            throw invalid("The image is corrupt or incomplete.");
        }
    }

    private ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    record ValidatedImage(byte[] bytes, String contentType) {}
}
