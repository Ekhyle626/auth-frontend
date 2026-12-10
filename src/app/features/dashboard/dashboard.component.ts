import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';

export interface DashboardUser {
  id?: number | string;
  name?: string;
  fullName?: string;
  email?: string;
  role?: string;
  age?: number | null;
  isVerified?: boolean;
  createdAt?: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, DatePipe, RouterLink, RouterLinkActive],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  user = computed<DashboardUser | null>(() => this.auth.currentUser() as DashboardUser | null);
  sessionMessage = signal<string | null>(null);

  displayName = computed(() => {
    const u = this.user();
    return u?.name || u?.fullName || u?.email || 'User';
  });

  isAdmin = computed(() => this.auth.isAdmin());

  private get apiBase(): string {
    const base = environment.apiUrl.replace(/\/+$/, '');
    return base.endsWith('/api') ? base : `${base}/api`;
  }

  ngOnInit(): void {
    this.verifySession();
  }

  formatRole(role?: string): string {
    if (this.isAdmin()) return 'Admin';
    if (!role) return 'User';
    return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
  }

  verifySession(): void {
    this.http.get<Record<string, any>>(`${this.apiBase}/auth/me`).subscribe({
      next: (res) => {
        const profile: DashboardUser =
          res?.['data']?.['user'] ?? res?.['user'] ?? res?.['data'] ?? (res as DashboardUser);
        this.auth.setUser(profile as any);
        this.sessionMessage.set('Session verified via /api/auth/me.');
      },
      error: () => {
        this.sessionMessage.set('Could not verify session.');
      },
    });
  }

  logout(): void {
    this.auth.logout();
  }
}