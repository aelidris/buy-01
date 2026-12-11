import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

export type Role = 'CLIENT' | 'SELLER';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatar: string | null;
}

export interface Session {
  token: string;
  expiresAt: string;
  user: Profile;
}

export interface ProductInput {
  name: string;
  description: string;
  price: number;
  quantity: number;
}

export interface Product extends ProductInput {
  id: string;
  imageUrls: string[];
}

interface ProductImage {
  id: string;
  url: string;
  productId: string;
  contentType: string;
}

export interface ApiProblem {
  detail?: string;
  errors?: Record<string, string>;
}

export function requestError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const problem = error.error as ApiProblem | null;
    if (problem?.errors) {
      return Object.entries(problem.errors).map(([field, detail]) => {
        const label = field.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
        return label.charAt(0).toUpperCase() + label.slice(1) + ' ' + detail + '.';
      }).join(' ');
    }
    if (problem?.detail) return problem.detail;
    if (error.status === 0) return 'Could not reach the marketplace. Check your connection and try again.';
    if (error.status === 401) return 'Please sign in to continue.';
    if (error.status === 403) return 'You do not have access to this action.';
    if (error.status === 404) return 'That item could not be found.';
  }
  return 'Something went wrong. Please try again.';
}

export const ACCEPTED_IMAGES = 'image/jpeg,image/png,image/gif,image/webp,image/bmp';
export const IMAGE_LIMIT = 2 * 1024 * 1024;

export function validateImage(file: File): string {
  if (!ACCEPTED_IMAGES.split(',').includes(file.type)) {
    return 'Choose a JPEG, PNG, GIF, WebP, or BMP image.';
  }
  if (file.size === 0 || file.size > IMAGE_LIMIT) {
    return 'Choose a non-empty image up to 2 MB.';
  }
  return '';
}

@Injectable({ providedIn: 'root' })
export class MarketplaceApi {
  private readonly http = inject(HttpClient);

  register(input: { name: string; email: string; password: string; role: Role }) {
    return this.http.post<Profile>('/auth/register', input);
  }

  login(input: { email: string; password: string }) {
    return this.http.post<Session>('/auth/login', input);
  }

  me() {
    return this.http.get<Profile>('/me');
  }

  saveProfile(input: { name: string; email: string; currentPassword: string }) {
    return this.http.put<Profile>('/me', input);
  }

  deleteAccount(password: string) {
    return this.http.delete<void>('/me', { body: { password } });
  }

  uploadAvatar(file: File) {
    return this.http.post<Profile>('/me/avatar', this.imageForm(file));
  }

  list(onlyMine = false) {
    return this.http.get<Product[]>(onlyMine ? '/products/mine' : '/products');
  }

  product(id: string) {
    return this.http.get<Product>('/products/' + encodeURIComponent(id));
  }

  saveProduct(input: ProductInput, id?: string) {
    return id ? this.http.put<Product>('/products/' + encodeURIComponent(id), input)
      : this.http.post<Product>('/products', input);
  }

  deleteProduct(id: string) {
    return this.http.delete<void>('/products/' + encodeURIComponent(id));
  }

  uploadImage(id: string, file: File) {
    const form = this.imageForm(file);
    form.append('productId', id);
    return this.http.post<ProductImage>('/media/images', form);
  }

  removeImage(url: string) {
    return this.http.delete<void>(url);
  }

  private imageForm(file: File) {
    const form = new FormData();
    form.append('file', file);
    return form;
  }
}
