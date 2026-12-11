import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Profile, Session, requestError } from './api';

@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly key = 'buy01.session';
  private readonly session = signal<Session | null>(this.restore());
  readonly profile = computed(() => this.session()?.user ?? null);

  token(): string | null {
    const active = this.session();
    return active && Date.parse(active.expiresAt) > Date.now() ? active.token : null;
  }

  save(session: Session) {
    sessionStorage.setItem(this.key, JSON.stringify(session));
    this.session.set(session);
  }

  update(profile: Profile) {
    const session = this.session();
    if (session) this.save({ ...session, user: profile });
  }

  clear() {
    sessionStorage.removeItem(this.key);
    this.session.set(null);
  }

  private restore(): Session | null {
    try {
      const session = JSON.parse(sessionStorage.getItem(this.key) ?? 'null') as Session | null;
      return session && Date.parse(session.expiresAt) > Date.now() ? session : null;
    } catch {
      return null;
    }
  }
}

@Injectable({ providedIn: 'root' })
export class Notice {
  private timer?: ReturnType<typeof setTimeout>;
  readonly message = signal('');
  readonly failed = signal(false);

  show(message: string, failed = false) {
    clearTimeout(this.timer);
    this.failed.set(failed);
    this.message.set(message);
    this.timer = setTimeout(() => this.message.set(''), 6500);
  }

  close() {
    clearTimeout(this.timer);
    this.message.set('');
  }
}

export const authGuard: CanActivateFn = (_route, state) => {
  const store = inject(SessionStore);
  const router = inject(Router);
  if (store.token()) return true;
  store.clear();
  return router.createUrlTree(['/sign-in'], { queryParams: { next: state.url } });
};

export const roleGuard: CanActivateFn = () => {
  if (inject(SessionStore).profile()?.role === 'SELLER') return true;
  inject(Notice).show('Only sellers can manage products.', true);
  return inject(Router).createUrlTree(['/']);
};

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionStore);
  const router = inject(Router);
  const notice = inject(Notice);
  const authEndpoint = request.url === '/auth/login' || request.url === '/auth/register';
  const marketplacePath = /^\/(?:me|products|media\/images)(?:\/|$)/.test(request.url);
  const token = marketplacePath && !authEndpoint ? session.token() : null;
  const authorized = token ? request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : request;
  return next(authorized).pipe(catchError((error: HttpErrorResponse) => {
    if (!authEndpoint && marketplacePath && error.status === 401) {
      const returnTo = router.url;
      session.clear();
      notice.show('Sign in to continue.', true);
      void router.navigate(['/sign-in'], { queryParams: { next: returnTo } });
    } else if (marketplacePath && error.status === 403) {
      notice.show(requestError(error), true);
    }
    return throwError(() => error);
  }));
};
