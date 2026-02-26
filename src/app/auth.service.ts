import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs/operators';
import { Observable } from 'rxjs';
import type { User } from './models';

interface LoginResponse {
  token: string;
  user: User;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly apiUrl = '/api';
  private currentUser?: User;
  private readonly isBrowser: boolean;

  constructor(private http: HttpClient, @Inject(PLATFORM_ID) platformId: Object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  login(identifier: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${this.apiUrl}/auth/login`, { identifier, password })
      .pipe(
        tap((res) => {
          if (!this.isBrowser) {
            this.currentUser = res.user;
            return;
          }
          localStorage.setItem('token', res.token);
          localStorage.setItem('user', JSON.stringify(res.user));
          this.currentUser = res.user;
        }),
      );
  }

  private get storage(): Storage | null {
    return this.isBrowser ? localStorage : null;
  }

  logout(): void {
    const storage = this.storage;
    if (!storage) {
      this.currentUser = undefined;
      return;
    }
    storage.removeItem('token');
    storage.removeItem('user');
    this.currentUser = undefined;
  }

  getToken(): string | null {
    const storage = this.storage;
    if (!storage) return null;
    return storage.getItem('token');
  }

  getUser(): User | undefined {
    if (!this.currentUser) {
      const storage = this.storage;
      if (!storage) return this.currentUser;
      const stored = storage.getItem('user');
      if (stored) {
        this.currentUser = JSON.parse(stored) as User;
      }
    }
    return this.currentUser;
  }

  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  isAdmin(): boolean {
    return this.getUser()?.role === 'ADMIN';
  }
}

