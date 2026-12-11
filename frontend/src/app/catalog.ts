import { CurrencyPipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';
import { MarketplaceApi, Product, requestError } from './api';

@Component({
  standalone: true,
  imports: [RouterLink, CurrencyPipe],
  template: `
    <section class="catalog-heading">
      <h1>Marketplace</h1>
      <p>Browse products from Buy 01 sellers.</p>
    </section>
    @if (error()) {
      <p class="alert alert-danger" role="alert">{{ error() }}</p>
    } @else if (products(); as items) {
      @if (items.length) {
        <div class="row row-cols-1 row-cols-sm-2 row-cols-lg-3 g-4">
          @for (product of items; track product.id) {
            <div class="col">
              <article class="product-card h-100">
                <a class="product-picture" [routerLink]="['/catalog', product.id]" [attr.aria-label]="product.name">
                  @if (product.imageUrls[0]; as image) { <img [src]="image" [alt]="product.name" loading="lazy"> }
                  @else { <span class="no-image">No image</span> }
                </a>
                <div class="product-copy">
                  <p class="stock">{{ product.quantity > 0 ? product.quantity + ' in stock' : 'Out of stock' }}</p>
                  <h2><a [routerLink]="['/catalog', product.id]">{{ product.name }}</a></h2>
                  <p class="price">{{ product.price | currency:'USD' }}</p>
                </div>
              </article>
            </div>
          }
        </div>
      } @else {
        <div class="empty-state"><h2>No products yet</h2><p>Products will appear here when sellers publish them.</p></div>
      }
    } @else { <p role="status" class="muted">Loading products…</p> }
  `,
})
export class CatalogPage {
  readonly products = signal<Product[] | null>(null);
  readonly error = signal('');

  constructor() {
    inject(MarketplaceApi).list().pipe(takeUntilDestroyed()).subscribe({
      next: items => this.products.set(items),
      error: error => this.error.set(requestError(error)),
    });
  }
}

@Component({
  standalone: true,
  imports: [RouterLink, CurrencyPipe],
  template: `
    <a class="back-link" routerLink="/">← Marketplace</a>
    @if (product(); as item) {
      <article class="row g-4 g-lg-5">
        <div class="col-md-7">
          <div class="product-picture detail-picture">
            @if (item.imageUrls[imageIndex()]; as image) { <img [src]="image" [alt]="item.name"> }
            @else { <span class="no-image">No image</span> }
          </div>
          @if (item.imageUrls.length > 1) {
            <div class="thumbnails">
              @for (image of item.imageUrls; track image; let index = $index) {
                <button type="button" [class.selected]="index === imageIndex()" [attr.aria-pressed]="index === imageIndex()"
                        [attr.aria-label]="'Show image ' + (index + 1)" (click)="imageIndex.set(index)">
                  <img [src]="image" alt="">
                </button>
              }
            </div>
          }
        </div>
        <div class="col-md-5 detail-copy">
          <h1>{{ item.name }}</h1>
          <p class="price">{{ item.price | currency:'USD' }}</p>
          <p class="stock">{{ item.quantity > 0 ? item.quantity + ' in stock' : 'Out of stock' }}</p>
          <p class="description">{{ item.description }}</p>
        </div>
      </article>
    } @else if (error()) { <p class="alert alert-danger" role="alert">{{ error() }}</p> }
    @else { <p role="status" class="muted">Loading product…</p> }
  `,
})
export class ProductPage {
  readonly product = signal<Product | null>(null);
  readonly error = signal('');
  readonly imageIndex = signal(0);

  constructor() {
    const api = inject(MarketplaceApi);
    inject(ActivatedRoute).paramMap.pipe(
      switchMap((params) => {
        this.imageIndex.set(0);
        this.product.set(null);
        this.error.set('');
        return api.product(params.get('id') ?? '');
      }),
      takeUntilDestroyed(inject(DestroyRef)),
    ).subscribe({
      next: product => this.product.set(product),
      error: error => this.error.set(requestError(error)),
    });
  }
}
