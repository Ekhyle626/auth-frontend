import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { catchError, of } from 'rxjs';
import { environment } from '../../../../environments/environment';

function extractErrorMessage(err: HttpErrorResponse): string {
  if (err.status === 0) {
    return 'Cannot reach backend server. Check if the API is running and CORS allows localhost:4200.';
  }

  const raw = err.error;
  if (!raw) {
    return `Registration failed (${err.status}).`;
  }

  if (typeof raw === 'string') {
    return raw;
  }

  const parts: string[] = [];
  if (typeof raw.message === 'string' && raw.message) {
    parts.push(raw.message);
  }

  const detailSource = raw.errors ?? raw.details ?? raw.error;
  if (typeof detailSource === 'string' && detailSource !== raw.message) {
    parts.push(detailSource);
  } else if (Array.isArray(detailSource)) {
    const items = detailSource
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const field = 'field' in item && item.field ? `${item.field}: ` : '';
          return `${field}${item.message || item.msg || JSON.stringify(item)}`;
        }
        return String(item);
      })
      .filter(Boolean);
    if (items.length) parts.push(items.join(' • '));
  } else if (detailSource && typeof detailSource === 'object') {
    const entries = Object.entries(detailSource)
      .filter(([key]) => key !== 'stack')
      .map(([k, v]) => (typeof v === 'string' ? `${k}: ${v}` : `${k}: ${JSON.stringify(v)}`));
    if (entries.length) parts.push(entries.join(' • '));
  }

  return parts.length ? parts.join(' — ') : 'Validation failed.';
}

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css',
})
export class RegisterComponent {
  private fb = inject(FormBuilder);
  private http = inject(HttpClient);
  private router = inject(Router);

  errorMsg = signal<string | null>(null);
  isSubmitting = signal(false);
  loading = this.isSubmitting;

  form = this.fb.group({
    fullName: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    age: [null as number | string | null],
    password: ['', [Validators.required, Validators.minLength(6)]],
    confirmPassword: ['', [Validators.required]],
  });

  onSubmit(): void {
    this.errorMsg.set(null);

    if (this.form.invalid) {
      this.errorMsg.set('Please complete all required fields properly.');
      return;
    }

    const { fullName, email, age, password, confirmPassword } = this.form.getRawValue();
    const nameVal = (fullName || '').trim();
    const emailVal = (email || '').trim();
    const passVal = password || '';

    if (passVal !== (confirmPassword || '')) {
      this.errorMsg.set('Passwords do not match.');
      return;
    }

    const payload: Record<string, unknown> = {
      name: nameVal,
      email: emailVal,
      password: passVal,
    };

    if (age !== null && age !== '' && !Number.isNaN(Number(age))) {
      payload['age'] = Number(age);
    }

    this.isSubmitting.set(true);

    const baseUrl = environment.apiUrl.replace(/\/+$/, '');
    const primaryUrl = `${baseUrl}/auth/register`;
    const fallbackUrl = baseUrl.endsWith('/api')
      ? `${baseUrl.replace(/\/api$/, '')}/auth/register`
      : `${baseUrl}/api/auth/register`;

    this.http
      .post<Record<string, unknown>>(primaryUrl, payload)
      .pipe(
        catchError((err: HttpErrorResponse) => {
          if (err.status === 404 && primaryUrl !== fallbackUrl) {
            return this.http.post<Record<string, unknown>>(fallbackUrl, payload);
          }
          throw err;
        }),
        catchError((err: HttpErrorResponse) => of({ __error: err }))
      )
      .subscribe((res: unknown) => {
        this.isSubmitting.set(false);

        if (res && typeof res === 'object' && '__error' in res) {
          const err = (res as { __error: HttpErrorResponse }).__error;
          this.errorMsg.set(extractErrorMessage(err));
          return;
        }

        const body = res as Record<string, unknown> | null;
        const dataObj =
          body && typeof body['data'] === 'object' && body['data'] !== null
            ? (body['data'] as Record<string, unknown>)
            : body;

        const token =
          (typeof dataObj?.['token'] === 'string' && dataObj['token']) ||
          (typeof dataObj?.['accessToken'] === 'string' && dataObj['accessToken']) ||
          null;

        if (token) {
          localStorage.setItem('token', token);
          this.router.navigate(['/dashboard']);
        } else {
          this.router.navigate(['/login']);
        }
      });
  }
}