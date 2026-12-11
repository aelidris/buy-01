import { Component, OnDestroy, inject, input, output, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ACCEPTED_IMAGES, MarketplaceApi, Product, requestError, validateImage } from './api';
import { Notice } from './session';

@Component({
  selector: 'app-image-manager',
  standalone: true,
  template: `
    <div class="upload-box">
      <label [for]="'product-image-' + productId()">Add a product image</label>
      <p class="muted mb-2">JPEG, PNG, GIF, WebP, or BMP. Maximum 2 MB per image.</p>
      <input class="form-control" type="file" [id]="'product-image-' + productId()"
             [accept]="accepted" [disabled]="busy()" (change)="choose($event)">
      @if (preview(); as image) {
        <div class="upload-preview">
          <img [src]="image" alt="Selected image preview">
          <button type="button" class="btn btn-market" [disabled]="busy()" (click)="upload()">
            {{ busy() ? 'Uploading…' : 'Upload image' }}
          </button>
        </div>
      }
      @if (error()) { <p class="field-error mt-2 mb-0" role="alert">{{ error() }}</p> }
    </div>
    @if (images().length) {
      <div class="image-grid">
        @for (url of images(); track url; let i = $index) {
          <figure>
            <img [src]="url" [alt]="'Product image ' + (i + 1)">
            <button type="button" class="btn btn-outline-danger btn-sm" [disabled]="busy()"
                    [attr.aria-label]="'Remove image ' + (i + 1)" (click)="remove(url)">Remove</button>
          </figure>
        }
      </div>
    } @else { <p class="muted mt-3 mb-0">No images attached.</p> }
  `,
})
export class ImageManager implements OnDestroy {
  private readonly api = inject(MarketplaceApi);
  private readonly notice = inject(Notice);
  private file: File | null = null;
  private fileInput?: HTMLInputElement;
  readonly accepted = ACCEPTED_IMAGES;
  readonly productId = input.required<string>();
  readonly images = input.required<string[]>();
  readonly imagesChange = output<string[]>();
  readonly preview = signal('');
  readonly error = signal('');
  readonly busy = signal(false);

  choose(event: Event) {
    this.clearPreview();
    this.error.set('');
    this.fileInput = event.target as HTMLInputElement;
    const file = this.fileInput.files?.[0];
    if (!file) return;
    const error = validateImage(file);
    if (error) {
      this.fileInput.value = '';
      this.report(error);
      return;
    }
    this.file = file;
    this.preview.set(URL.createObjectURL(file));
  }

  upload() {
    if (!this.file || this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    this.api.uploadImage(this.productId(), this.file).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: image => {
        this.imagesChange.emit([...this.images(), image.url]);
        this.clearPreview();
        if (this.fileInput) this.fileInput.value = '';
        this.notice.show('Image uploaded.');
      },
      error: error => this.report(requestError(error)),
    });
  }

  remove(url: string) {
    this.error.set('');
    this.busy.set(true);
    this.api.removeImage(url).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.imagesChange.emit(this.images().filter(image => image !== url));
        this.notice.show('Image removed.');
      },
      error: error => this.report(requestError(error)),
    });
  }

  ngOnDestroy() {
    this.clearPreview();
  }

  private clearPreview() {
    if (this.preview()) URL.revokeObjectURL(this.preview());
    this.preview.set('');
    this.file = null;
  }

  private report(error: string) {
    this.error.set(error);
    this.notice.show(error, true);
  }
}

@Component({
  standalone: true,
  imports: [RouterLink, ImageManager],
  template: `
    <a class="back-link" routerLink="/seller">← Seller dashboard</a>
    <h1>Product images</h1>
    @if (product(); as item) {
      <p class="muted">{{ item.name }}</p>
      <section class="form-panel media-panel">
        <app-image-manager [productId]="item.id" [images]="item.imageUrls" (imagesChange)="changeImages($event)" />
      </section>
    } @else if (error()) { <p class="alert alert-danger" role="alert">{{ error() }}</p> }
    @else { <p class="muted" role="status">Loading product…</p> }
  `,
})
export class MediaPage {
  readonly product = signal<Product | null>(null);
  readonly error = signal('');

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id');
    inject(MarketplaceApi).list(true).subscribe({
      next: products => {
        const item = products.find(product => product.id === id);
        if (item) this.product.set(item);
        else this.error.set('Product not found in your catalog.');
      },
      error: error => this.error.set(requestError(error)),
    });
  }

  changeImages(imageUrls: string[]) {
    this.product.update(item => item ? { ...item, imageUrls } : null);
  }
}
