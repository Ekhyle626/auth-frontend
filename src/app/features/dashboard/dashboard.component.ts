import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface User {
  id: number | string;
  fullName?: string;
  name?: string;
  email: string;
  role: string;
  age?: number | null;
  isVerified?: boolean;
  createdAt: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnInit {
  private http = inject(HttpClient);
  private router = inject(Router);

  user = signal<User | null>(null);
  sessionStatus = signal<string | null>(null);

  ngOnInit(): void {
    this.verifySession(false);
  }

  verifySession(showNotice = true): void {
    this.http.get<{ data?: User } & User>(`${environment.apiUrl}/auth/me`).subscribe({
      next: (res) => {
        const profile = (res as { data?: User }).data ?? (res as User);
        this.user.set(profile);
        if (showNotice) {
          this.sessionStatus.set('Session verified via /api/auth/me.');
        }
      },
      error: () => {
        if (showNotice) {
          this.sessionStatus.set('Could not verify session.');
        }
      },
    });
  }

  displayName(): string {
    const u = this.user();
    return u?.fullName || u?.name || 'Ethan Khyle';
  }

  displayRole(): string {
    const role = this.user()?.role || 'user';
    return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
  }

  logout(): void {
    localStorage.removeItem('token');
    sessionStorage.removeItem('token');
    this.router.navigate(['/login']);
  }
}