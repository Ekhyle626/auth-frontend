import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, map } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface User {
  id: number | string;
  name?: string;
  fullName?: string;
  email: string;
  role?: string;
  age?: number | null;
  isActive?: boolean;
  createdAt?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  age?: number;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private apiUrl = environment.apiUrl.replace(/\/+$/, '');

  private readonly adminEmails = ['ethankhyle@gmail.com'];

  private currentUserSignal = signal<User | null>(this.getStoredUser());
  private tokenSignal = signal<string | null>(this.getStoredToken());
  private loadingSignal = signal<boolean>(false);
  private errorSignal = signal<string | null>(null);

  isLoggedIn = computed(() => !!this.tokenSignal() && !!this.currentUserSignal());
  currentUser = computed(() => this.currentUserSignal());
  currentToken = computed(() => this.tokenSignal());
  isLoading = computed(() => this.loadingSignal());
  error = computed(() => this.errorSignal());

  displayName = computed(() => {
    const u = this.currentUserSignal();
    return u?.name || u?.fullName || u?.email || 'User';
  });

  roleLabel = computed(() => {
    const raw = (this.currentUserSignal()?.role || 'user').toLowerCase();
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  });

  isAdmin = computed(
    () => (this.currentUserSignal()?.role || '').toLowerCase() === 'admin'
  );

  login(credentials: LoginRequest): Observable<AuthResponse> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http
      .post<ApiResponse<AuthResponse> | AuthResponse>(
        `${this.apiUrl}/auth/login`,
        credentials
      )
      .pipe(
        map((res) => {
          const raw = res as Record<string, any>;
          const authData: AuthResponse =
            raw?.['data']?.['token'] ? raw['data'] : (res as AuthResponse);
          return authData;
        }),
        tap({
          next: (authData) => {
            this.loadingSignal.set(false);
            if (authData?.token && authData?.user) {
              this.handleLoginSuccess(authData);
            }
          },
          error: (error) => {
            this.loadingSignal.set(false);
            this.errorSignal.set(
              error.error?.error?.message || error.error?.message || 'Login failed'
            );
          },
        })
      );
  }

  register(data: RegisterRequest): Observable<{ message: string }> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    return this.http
      .post<ApiResponse<{ message: string; userId: number }>>(
        `${this.apiUrl}/auth/register`,
        data
      )
      .pipe(
        tap({
          error: (error) => {
            this.loadingSignal.set(false);
            this.errorSignal.set(
              error.error?.error?.message || error.error?.message || 'Registration failed'
            );
          },
        }),
        map((response) => {
          this.loadingSignal.set(false);
          return { message: response.data?.message || 'Registration successful' };
        })
      );
  }

  verifyEmail(token: string): Observable<{ message: string }> {
    return this.http
      .get<ApiResponse<null>>(`${this.apiUrl}/auth/verify-email?token=${token}`)
      .pipe(
        map((response) => ({
          message: response.message || 'Email verified successfully',
        }))
      );
  }

  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http
      .post<ApiResponse<null>>(`${this.apiUrl}/auth/forgot-password`, { email })
      .pipe(
        map((response) => ({
          message: response.message || 'Reset link sent',
        }))
      );
  }

  resetPassword(token: string, newPassword: string): Observable<{ message: string }> {
    return this.http
      .post<ApiResponse<null>>(`${this.apiUrl}/auth/reset-password`, {
        token,
        newPassword,
      })
      .pipe(
        map((response) => ({
          message: response.message || 'Password reset successful',
        }))
      );
  }

  getCurrentUser(): Observable<User> {
    return this.http
      .get<ApiResponse<User> | { user?: User } | User>(`${this.apiUrl}/auth/me`)
      .pipe(
        map((res) => {
          const raw = res as Record<string, any>;
          const user: User =
            raw?.['data']?.['user'] ?? raw?.['user'] ?? raw?.['data'] ?? (res as User);
          return this.normalizeUser(user);
        }),
        tap((user) => {
          if (user && typeof user === 'object') {
            this.currentUserSignal.set(user);
            localStorage.setItem('current_user', JSON.stringify(user));
          }
        })
      );
  }

  setUser(user: User | null): void {
    const normalized = user ? this.normalizeUser(user) : null;
    this.currentUserSignal.set(normalized);
    if (normalized) {
      localStorage.setItem('current_user', JSON.stringify(normalized));
    } else {
      localStorage.removeItem('current_user');
    }
  }

  logout(): void {
    this.currentUserSignal.set(null);
    this.tokenSignal.set(null);
    localStorage.removeItem('auth_token');
    localStorage.removeItem('current_user');
    this.router.navigate(['/auth/login']);
  }

  clearError(): void {
    this.errorSignal.set(null);
  }

  private normalizeUser(user: User): User {
    const email = (user?.email || '').toLowerCase().trim();
    const isForcedAdmin = this.adminEmails.includes(email);
    const role = isForcedAdmin
      ? 'admin'
      : (user?.role || 'user').toLowerCase();

    return {
      ...user,
      role,
    };
  }

  private handleLoginSuccess(authData: AuthResponse): void {
    const normalizedUser = this.normalizeUser(authData.user);
    this.tokenSignal.set(authData.token);
    this.currentUserSignal.set(normalizedUser);
    localStorage.setItem('auth_token', authData.token);
    localStorage.setItem('current_user', JSON.stringify(normalizedUser));
  }

  private getStoredToken(): string | null {
    return localStorage.getItem('auth_token');
  }

  private getStoredUser(): User | null {
    const stored = localStorage.getItem('current_user');
    if (!stored) return null;
    try {
      const parsed = JSON.parse(stored) as User;
      return this.normalizeUser(parsed);
    } catch {
      return null;
    }
  }
}