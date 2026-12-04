import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './login.component.html',
  
})
export class LoginComponent implements OnInit {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  private returnUrl = '/dashboard';

  loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]]
  });

  // Falls back to a local signal if AuthService doesn't expose these signals
  isLoading = this.authService.isLoading ?? signal(false);
  error = this.authService.error ?? signal<string | null>(null);

  ngOnInit(): void {
    this.returnUrl = this.route.snapshot.queryParams['returnUrl'] || '/dashboard';
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    // Clear previous error before starting a new login attempt
    if ('set' in this.error && typeof this.error.set === 'function') {
      this.error.set(null);
    }

    const { email, password } = this.loginForm.getRawValue();

    this.authService
      .login({ email: email!, password: password! })
      .pipe(
        finalize(() => {
          if ('set' in this.isLoading && typeof this.isLoading.set === 'function') {
            this.isLoading.set(false);
          }
        })
      )
      .subscribe({
        next: () => {
          this.router.navigateByUrl(this.returnUrl);
        },
        error: (err) => {
          const message =
            err?.error?.message ||
            err?.message ||
            'Login failed. Please check your credentials and try again.';

          if ('set' in this.error && typeof this.error.set === 'function') {
            this.error.set(message);
          }

          console.error('Login failed:', err);
        }
      });
  }

  get f() {
    return this.loginForm.controls;
  }
}