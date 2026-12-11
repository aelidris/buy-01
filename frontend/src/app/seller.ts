import { CurrencyPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { MarketplaceApi, Product, requestError } from './api';
import { FieldError, notWhitespace } from './field-error';
import { ImageManager } from './images';
import { Notice } from './session';

function price(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (value == null) return null;
  return value > 0 && value <= 999999999.99 && /^\d+(\.\d{1,2})?$/.test(String(value))
    ? null : { price: true };
}

function quantity(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (value == null) return null;
  return Number.isInteger(value) && value >= 0 && value <= 2147483647 ? null : { quantity: true };
}

@Component({
  standalone: true,
  imports: [RouterLink, CurrencyPipe, ReactiveFormsModule, FieldError, ImageManager],
  template: `
    <div class="section-heading">
      <div><h1>Seller dashboard</h1><p class="muted mb-0">Manage your marketplace products and images.</p></div>
      @if (!editorOpen()) { <button class="btn btn-market" type="button" (click)="openEditor()">Add product</button> }
    </div>

    @if (editorOpen()) {
      <section class="form-panel editor-panel mb-4" aria-labelledby="editor-heading">
        <h2 id="editor-heading">{{ editing() ? 'Edit product' : 'Add product' }}</h2>
        <form [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="form-field">
            <label for="product-name">Product name</label>
            <input class="form-control" id="product-name" formControlName="name" maxlength="120">
            <app-field-error [control]="form.controls.name" />
          </div>
          <div class="form-field">
            <label for="description">Description</label>
            <textarea class="form-control" id="description" rows="4" formControlName="description" maxlength="2000"></textarea>
            <app-field-error [control]="form.controls.description" />
          </div>
          <div class="row">
            <div class="form-field col-sm-6">
              <label for="price">Price (USD)</label>
              <input class="form-control" type="number" id="price" formControlName="price" step="0.01" min="0.01">
              <app-field-error [control]="form.controls.price" />
            </div>
            <div class="form-field col-sm-6">
              <label for="quantity">Quantity</label>
              <input class="form-control" type="number" id="quantity" formControlName="quantity" step="1" min="0">
              <app-field-error [control]="form.controls.quantity" />
            </div>
          </div>
          @if (formError()) { <p class="alert alert-danger" role="alert">{{ formError() }}</p> }
          <div class="d-flex flex-wrap gap-2">
            <button type="submit" class="btn btn-market" [disabled]="busy()">{{ editing() ? 'Save changes' : 'Create product' }}</button>
            <button type="button" class="btn btn-outline-market" [disabled]="busy()" (click)="editorOpen.set(false)">Close editor</button>
          </div>
        </form>
        @for (item of editing() ? [editing()!] : []; track item.id) {
          <div class="mt-4 pt-4 border-top">
            <h3 class="h5">Product images</h3>
            <app-image-manager [productId]="item.id" [images]="item.imageUrls" (imagesChange)="changeImages(item, $event)" />
          </div>
        } @empty { <p class="muted mt-3 mb-0">Save the product to add images.</p> }
      </section>
    }

    @if (deleteTarget(); as item) {
      <div class="alert alert-warning" role="alert">
        <p>Delete <strong>{{ item.name }}</strong> from the marketplace?</p>
        <button type="button" class="btn btn-danger me-2" [disabled]="busy()" (click)="remove(item)">Delete product</button>
        <button type="button" class="btn btn-outline-market" [disabled]="busy()" (click)="deleteTarget.set(null)">Cancel</button>
      </div>
    }
    @if (error()) { <p class="alert alert-danger" role="alert">{{ error() }}</p> }
    @if (products(); as items) {
      @if (items.length) {
        <section class="seller-list" aria-label="Your products">
          @for (item of items; track item.id) {
            <article class="seller-row">
              <div class="row-thumb">
                @if (item.imageUrls[0]; as image) { <img [src]="image" alt=""> }
                @else { <span class="no-image">No image</span> }
              </div>
              <div class="seller-product">
                <h2 class="h5"><a [routerLink]="['/catalog', item.id]">{{ item.name }}</a></h2>
                <p class="muted mb-0">{{ item.price | currency:'USD' }} · {{ item.quantity }} in stock</p>
              </div>
              <div class="d-flex flex-wrap gap-2 seller-actions">
                <button type="button" class="btn btn-outline-market btn-sm" [disabled]="busy()" (click)="openEditor(item)">Edit</button>
                <a class="btn btn-outline-market btn-sm" [routerLink]="['/seller/media', item.id]">Images</a>
                <button type="button" class="btn btn-outline-danger btn-sm" [disabled]="busy()" (click)="deleteTarget.set(item)">Delete</button>
              </div>
            </article>
          }
        </section>
      } @else { <div class="empty-state"><h2>No products yet</h2><p>Add your first product to start selling.</p></div> }
    } @else if (!error()) { <p class="muted" role="status">Loading your products…</p> }
  `,
})
export class SellerPage {
  private readonly api = inject(MarketplaceApi);
  private readonly notice = inject(Notice);
  private readonly builder = inject(NonNullableFormBuilder);
  readonly products = signal<Product[] | null>(null);
  readonly editing = signal<Product | null>(null);
  readonly deleteTarget = signal<Product | null>(null);
  readonly editorOpen = signal(false);
  readonly error = signal('');
  readonly formError = signal('');
  readonly busy = signal(false);

  readonly form = this.builder.group({
    name: ['', [Validators.required, notWhitespace, Validators.maxLength(120)]],
    description: ['', [Validators.required, notWhitespace, Validators.maxLength(2000)]],
    price: this.builder.control<number | null>(null, [Validators.required, price]),
    quantity: this.builder.control<number | null>(0, [Validators.required, quantity]),
  });

  constructor() {
    this.api.list(true).subscribe({
      next: products => this.products.set(products),
      error: error => this.error.set(requestError(error)),
    });
  }

  openEditor(item?: Product) {
    this.editing.set(item ?? null);
    this.formError.set('');
    this.form.reset(item ?? { name: '', description: '', price: null, quantity: 0 });
    this.editorOpen.set(true);
  }

  save() {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    const input = this.form.getRawValue();
    if (input.price == null || input.quantity == null) return;
    const id = this.editing()?.id;
    this.formError.set('');
    this.busy.set(true);
    this.api.saveProduct({ ...input, price: input.price, quantity: input.quantity }, id)
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: item => {
          if (id) this.updateList(item);
          else this.products.update(items => [item, ...(items ?? [])]);
          this.editing.set(item);
          this.notice.show(id ? 'Product updated.' : 'Product created. You can now add images.');
        },
        error: error => this.formError.set(requestError(error)),
      });
  }

  changeImages(item: Product, imageUrls: string[]) {
    const updated = { ...item, imageUrls };
    this.updateList(updated);
    if (this.editing()?.id === item.id) this.editing.set(updated);
  }

  remove(item: Product) {
    this.error.set('');
    this.busy.set(true);
    this.api.deleteProduct(item.id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.products.update(items => items?.filter(product => product.id !== item.id) ?? []);
        this.deleteTarget.set(null);
        if (this.editing()?.id === item.id) this.editorOpen.set(false);
        this.notice.show('Product deleted.');
      },
      error: error => this.error.set(requestError(error)),
    });
  }

  private updateList(item: Product) {
    this.products.update(items => items?.map(product => product.id === item.id ? item : product) ?? [item]);
  }
}
