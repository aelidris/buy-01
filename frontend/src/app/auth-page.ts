import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, switchMap } from 'rxjs';
import { MarketplaceApi, Role, requestError } from './api';
import { FieldError, notWhitespace } from './field-error';
import { Notice, SessionStore } from './session';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, FieldError],
  template: `
    <section class="auth-shell">
      <div class="form-panel">
        <h1>{{ registering ? 'Create your account' : 'Sign in' }}</h1>
        <p class="muted">{{ registering ? 'Choose how you want to use the marketplace.' : 'Access your marketplace account.' }}</p>
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          @if (registering) {
            <div class="form-field">
              <label for="name">Name</label>
              <input id="name" class="form-control" autocomplete="name" formControlName="name">
              <app-field-error [control]="form.controls.name" />
            </div>
          }
          <div class="form-field">
            <label for="email">Email</label>
            <input id="email" class="form-control" type="email" autocomplete="email" formControlName="email">
            <app-field-error [control]="form.controls.email" />
          </div>
          <div class="form-field">
            <label for="password">Password</label>
            <input id="password" class="form-control" type="password"
                   [autocomplete]="registering ? 'new-password' : 'current-password'" formControlName="password">
            @if (registering) { <small class="muted">At least 8 characters and up to 72 UTF-8 bytes.</small> }
            <app-field-error [control]="form.controls.password" />
          </div>
          @if (registering) {
            <fieldset class="form-field">
              <legend class="field-label">Account type</legend>
              <div class="role-options">
                <label><input type="radio" value="CLIENT" formControlName="role"> Client</label>
                <label><input type="radio" value="SELLER" formControlName="role"> Seller</label>
              </div>
            </fieldset>
          }
          @if (error()) { <p class="alert alert-danger" role="alert">{{ error() }}</p> }
          <button class="btn btn-market w-100" type="submit" [disabled]="busy()">
            {{ busy() ? 'Please wait…' : registering ? 'Create account' : 'Sign in' }}
          </button>
        </form>
        <p class="auth-switch">
          @if (registering) {
            Already have an account? <a routerLink="/sign-in" queryParamsHandling="preserve">Sign in</a>
          } @else {
            New to Buy 01? <a routerLink="/sign-up" queryParamsHandling="preserve">Create an account</a>
          }
        </p>
      </div>
    </section>
  `,
})
export class AuthPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(MarketplaceApi);
  private readonly session = inject(SessionStore);
  private readonly notice = inject(Notice);
  private readonly builder = inject(NonNullableFormBuilder);
  readonly registering = this.route.snapshot.data['registering'] === true;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly form = this.builder.group({
    name: ['', this.registering ? [Validators.required, notWhitespace, Validators.maxLength(100)] : []],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: ['', this.registering
      ? [Validators.required, Validators.minLength(8), Validators.maxLength(72), notWhitespace]
      : [Validators.required, Validators.maxLength(72)]],
    role: this.builder.control<Role>('CLIENT'),
  });

  submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    const input = this.form.getRawValue();
    const credentials = { email: input.email, password: input.password };
    const request = this.registering
      ? this.api.register(input).pipe(switchMap(() => this.api.login(credentials)))
      : this.api.login(credentials);

    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: session => {
        this.session.save(session);
        if (this.registering) this.notice.show('Account created.');
        const next = this.route.snapshot.queryParamMap.get('next');
        const destination = next?.startsWith('/') && !next.startsWith('//') && !next.includes('\\')
          ? next : session.user.role === 'SELLER' ? '/seller' : '/';
        void this.router.navigateByUrl(destination);
      },
      error: error => this.error.set(requestError(error)),
    });
  }
}
