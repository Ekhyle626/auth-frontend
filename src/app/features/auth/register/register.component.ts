import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './register.component.html',
 
})
export class RegisterComponent {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);

  successMessage: string | null = null;

  registerForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [
      Validators.required,
      Validators.minLength(8),
      Validators.pattern(/^(?=.*[A-Za-z])(?=.*\d)/)
    ]],
    confirmPassword: ['', Validators.required],
    age: [null as number | null, [Validators.min(13), Validators.max(120)]]
  });

  isLoading = this.authService.isLoading ?? signal(false);
  error = this.authService.error ?? signal<string | null>(null);

  onSubmit(): void {
    this.successMessage = null;

    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }

    this.setError(null);

    const { name, email, password, confirmPassword, age } = this.registerForm.getRawValue();

    if (password !== confirmPassword) {
      this.setError('Passwords do not match');
      return;
    }

    this.authService
      .register({
        name: name!,
        email: email!,
        password: password!,
        age: age ?? undefined
      })
      .pipe(
        finalize(() => {
          if ('set' in this.isLoading && typeof this.isLoading.set === 'function') {
            this.isLoading.set(false);
          }
        })
      )
      .subscribe({
        next: (response) => {
          this.successMessage = response?.message ?? 'Registration successful.';
          this.registerForm.reset();
        },
        error: (err) => {
          const message =
            err?.error?.message ||
            err?.message ||
            'Registration failed. Please try again.';
          this.setError(message);
          console.error('Registration failed:', err);
        }
      });
  }

  get f() {
    return this.registerForm.controls;
  }

  private setError(message: string | null): void {
    if ('set' in this.error && typeof this.error.set === 'function') {
      this.error.set(message);
    }
  }
}