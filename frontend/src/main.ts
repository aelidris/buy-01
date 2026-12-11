import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, Routes, provideRouter } from '@angular/router';
import { Notice, SessionStore, authGuard, authInterceptor, roleGuard } from './app/session';

const routes: Routes = [
  { path: '', title: 'Buy 01 | Marketplace', loadComponent: () => import('./app/catalog').then(m => m.CatalogPage) },
  { path: 'catalog/:id', title: 'Buy 01 | Product', loadComponent: () => import('./app/catalog').then(m => m.ProductPage) },
  { path: 'sign-in', title: 'Buy 01 | Sign in', loadComponent: () => import('./app/auth-page').then(m => m.AuthPage) },
  { path: 'sign-up', title: 'Buy 01 | Create account', data: { registering: true },
    loadComponent: () => import('./app/auth-page').then(m => m.AuthPage) },
  { path: 'profile', title: 'Buy 01 | Profile', canActivate: [authGuard],
    loadComponent: () => import('./app/profile').then(m => m.ProfilePage) },
  { path: 'seller/media/:id', title: 'Buy 01 | Product images', canActivate: [authGuard, roleGuard],
    loadComponent: () => import('./app/images').then(m => m.MediaPage) },
  { path: 'seller', title: 'Buy 01 | Seller dashboard', canActivate: [authGuard, roleGuard],
    loadComponent: () => import('./app/seller').then(m => m.SellerPage) },
  { path: '**', redirectTo: '' },
];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="site-header">
      <div class="container site-nav">
        <a class="brand" routerLink="/" aria-label="Buy 01 home">Buy<span>01</span></a>
        <nav aria-label="Main navigation">
          <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{exact: true}">Marketplace</a>
          @if (session.profile(); as user) {
            @if (user.role === 'SELLER') { <a routerLink="/seller" routerLinkActive="active">Seller dashboard</a> }
            <a routerLink="/profile" routerLinkActive="active">Profile</a>
            <button class="btn btn-sm btn-outline-market" type="button" (click)="signOut()">Sign out</button>
          } @else {
            <a routerLink="/sign-in" routerLinkActive="active">Sign in</a>
            <a class="btn btn-sm btn-market" routerLink="/sign-up">Create account</a>
          }
        </nav>
      </div>
    </header>
    <main class="container page-content"><router-outlet /></main>
    @if (notice.message()) {
      <aside class="app-notice" [class.failed]="notice.failed()" role="status">
        <span>{{ notice.message() }}</span>
        <button type="button" class="btn-close btn-close-white" aria-label="Dismiss notification" (click)="notice.close()"></button>
      </aside>
    }
  `,
})
class App {
  private readonly router = inject(Router);
  readonly session = inject(SessionStore);
  readonly notice = inject(Notice);

  signOut() {
    this.session.clear();
    void this.router.navigateByUrl('/');
  }
}

bootstrapApplication(App, {
  providers: [provideRouter(routes), provideHttpClient(withInterceptors([authInterceptor]))],
}).catch(error => console.error(error));
