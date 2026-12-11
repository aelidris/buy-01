import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { ACCEPTED_IMAGES, MarketplaceApi, Profile, requestError, validateImage } from './api';
import { FieldError, notWhitespace } from './field-error';
import { Notice, SessionStore } from './session';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, FieldError],
  template: `
    <h1>Your profile</h1>
    @if (profile(); as user) {
      <section class="form-panel profile-panel">
        <div class="profile-summary">
          @if (user.avatar; as avatar) { <img class="avatar" [src]="avatar" alt="Profile avatar"> }
          @else { <span class="avatar avatar-initial" aria-hidden="true">{{ user.name.charAt(0).toUpperCase() }}</span> }
          <div><h2 class="h5 mb-1">{{ user.name }}</h2><p class="muted mb-0">{{ user.role === 'SELLER' ? 'Seller' : 'Client' }}</p></div>
        </div>
        <form [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="form-field">
            <label for="profile-name">Name</label>
            <input class="form-control" id="profile-name" autocomplete="name" formControlName="name">
            <app-field-error [control]="form.controls.name" />
          </div>
          <div class="form-field">
            <label for="profile-email">Email</label>
            <input class="form-control" id="profile-email" type="email" autocomplete="email" formControlName="email">
            <app-field-error [control]="form.controls.email" />
          </div>
          @if (form.controls.email.value.trim().toLowerCase() !== user.email) {
            <div class="form-field">
              <label for="confirm-email-update">Current password</label>
              <input class="form-control" id="confirm-email-update" type="password"
                     autocomplete="current-password" formControlName="currentPassword">
              <small class="muted">Confirm your password to change your email.</small>
            </div>
          }
          @if (error()) { <p class="alert alert-danger" role="alert">{{ error() }}</p> }
          <button class="btn btn-market" type="submit" [disabled]="busy()">Save profile</button>
        </form>
        @if (user.role === 'SELLER') {
          <div class="mt-4 pt-4 border-top">
            <label for="avatar-file">Upload an avatar</label>
            <p class="muted mb-2">JPEG, PNG, GIF, WebP, or BMP. Maximum 2 MB.</p>
            <input class="form-control" id="avatar-file" type="file" [accept]="accepted" [disabled]="busy()"
                   (change)="uploadAvatar($event)">
            @if (avatarError()) { <p class="field-error mt-2" role="alert">{{ avatarError() }}</p> }
          </div>
        }
        <div class="mt-4 pt-4 border-top">
          @if (confirmDelete()) {
            <form [formGroup]="deletion" (ngSubmit)="remove()" novalidate>
              <div class="form-field">
                <label for="delete-password">Current password</label>
                <input class="form-control" id="delete-password" type="password"
                       autocomplete="current-password" formControlName="password">
                <app-field-error [control]="deletion.controls.password" />
              </div>
              @if (user.role === 'SELLER') { <p class="muted">Delete your products before closing your seller account.</p> }
              @if (deleteError()) { <p class="alert alert-danger" role="alert">{{ deleteError() }}</p> }
              <button class="btn btn-danger me-2" type="submit" [disabled]="busy()">Confirm account deletion</button>
              <button class="btn btn-outline-market" type="button" [disabled]="busy()" (click)="cancelDelete()">Cancel</button>
            </form>
          } @else {
            <button class="btn btn-outline-danger" type="button" (click)="confirmDelete.set(true)">Delete account</button>
          }
        </div>
      </section>
    } @else if (error()) { <p class="alert alert-danger" role="alert">{{ error() }}</p> }
    @else { <p class="muted" role="status">Loading profile…</p> }
  `,
})
export class ProfilePage {
  private readonly api = inject(MarketplaceApi);
  private readonly session = inject(SessionStore);
  private readonly notice = inject(Notice);
  private readonly router = inject(Router);
  private readonly builder = inject(NonNullableFormBuilder);
  readonly profile = signal<Profile | null>(null);
  readonly error = signal('');
  readonly deleteError = signal('');
  readonly avatarError = signal('');
  readonly busy = signal(false);
  readonly confirmDelete = signal(false);
  readonly accepted = ACCEPTED_IMAGES;
  readonly form = this.builder.group({
    name: ['', [Validators.required, notWhitespace, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    currentPassword: ['', Validators.maxLength(72)],
  });
  readonly deletion = this.builder.group({ password: ['', [Validators.required, Validators.maxLength(72)]] });

  constructor() {
    this.api.me().subscribe({
      next: user => this.apply(user),
      error: error => this.error.set(requestError(error)),
    });
  }

  save() {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    this.api.saveProfile(this.form.getRawValue()).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: user => {
        this.apply(user);
        this.notice.show('Profile saved.');
      },
      error: error => this.error.set(requestError(error)),
    });
  }

  uploadAvatar(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    this.avatarError.set('');
    const error = validateImage(file);
    if (error) {
      this.reportAvatar(error);
      return;
    }
    this.busy.set(true);
    this.api.uploadAvatar(file).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: user => {
        this.profile.set(user);
        this.session.update(user);
        this.notice.show('Avatar updated.');
      },
      error: error => this.reportAvatar(requestError(error)),
    });
  }

  remove() {
    this.deletion.markAllAsTouched();
    if (this.deletion.invalid || this.busy()) return;
    this.deleteError.set('');
    this.busy.set(true);
    this.api.deleteAccount(this.deletion.getRawValue().password).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.session.clear();
        this.notice.show('Account deleted.');
        void this.router.navigateByUrl('/');
      },
      error: error => this.deleteError.set(requestError(error)),
    });
  }

  cancelDelete() {
    this.confirmDelete.set(false);
    this.deleteError.set('');
    this.deletion.reset();
  }

  private apply(user: Profile) {
    this.profile.set(user);
    this.session.update(user);
    this.form.reset({ name: user.name, email: user.email, currentPassword: '' });
  }

  private reportAvatar(error: string) {
    this.avatarError.set(error);
    this.notice.show(error, true);
  }
}
