import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';

export interface ManagedUser {
  id: number | string;
  name?: string;
  fullName?: string;
  email: string;
  role: string;
  disabled?: boolean;
  isActive?: boolean;
  isVerified?: boolean;
  createdAt?: string;
}

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, RouterLink, RouterLinkActive],
  templateUrl: './users.component.html',
  styleUrls: ['./users.component.scss'],
})
export class UsersComponent implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  users = signal<ManagedUser[]>([]);
  currentUserName = signal('User');
  currentUserRole = signal('Admin');
  statusMessage = signal<string | null>(null);
  isLoading = signal(false);

  // Add User Modal state
  showAddUserModal = signal(false);
  newUserName = '';
  newUserEmail = '';
  newUserPassword = '';
  newUserRole: 'user' | 'admin' = 'user';

  search = signal('');
  roleFilter = signal<'All' | 'Admin' | 'User' | 'Disabled'>('All');

  private get apiBase(): string {
    const base = environment.apiUrl.replace(/\/+$/, '');
    return base.endsWith('/api') ? base : `${base}/api`;
  }

  totalCount = computed(() => this.users().length);
  adminCount = computed(
    () => this.users().filter((u) => (u.role || '').toLowerCase() === 'admin').length
  );
  disabledCount = computed(() => this.users().filter((u) => this.isUserDisabled(u)).length);

  filteredUsers = computed(() => {
    const q = this.search().toLowerCase().trim();
    const filter = this.roleFilter();

    return this.users().filter((u) => {
      const display = this.getUserDisplayName(u).toLowerCase();
      const matchesQuery =
        !q ||
        display.includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        String(u.id).includes(q);

      const isAdmin = (u.role || '').toLowerCase() === 'admin';
      const isDisabled = this.isUserDisabled(u);

      const matchesFilter =
        filter === 'All' ||
        (filter === 'Admin' && isAdmin && !isDisabled) ||
        (filter === 'User' && !isAdmin && !isDisabled) ||
        (filter === 'Disabled' && isDisabled);

      return matchesQuery && matchesFilter;
    });
  });

  ngOnInit(): void {
    const cached = this.auth.currentUser();
    if (cached) {
      this.currentUserName.set(cached.name || cached.fullName || cached.email);
      if (cached.role) this.currentUserRole.set(this.formatRole(cached.role));
    }
    this.loadCurrentUser();
    this.loadUsers();
  }

  getUserDisplayName(u: ManagedUser): string {
    return u.name || u.fullName || u.email || 'User';
  }

  isUserDisabled(u: ManagedUser): boolean {
    if (typeof u.disabled === 'boolean') return u.disabled;
    if (typeof u.isActive === 'boolean') return !u.isActive;
    return false;
  }

  isProtected(u: ManagedUser): boolean {
    const currentEmail = (this.auth.currentUser()?.email || '').toLowerCase();
    const isSelf = !!currentEmail && (u.email || '').toLowerCase() === currentEmail;
    return (u.role || '').toLowerCase() === 'admin' || isSelf;
  }

  loadCurrentUser(): void {
    this.http.get<Record<string, any>>(`${this.apiBase}/auth/me`).subscribe({
      next: (res) => {
        const profile = res?.['data']?.['user'] ?? res?.['user'] ?? res?.['data'] ?? res;
        const name = profile?.name || profile?.fullName;
        if (name) this.currentUserName.set(name);
        if (profile?.role) this.currentUserRole.set(this.formatRole(profile.role));
      },
    });
  }

  loadUsers(): void {
    this.isLoading.set(true);
    this.http.get<Record<string, any>>(`${this.apiBase}/users`).subscribe({
      next: (res) => {
        const list = Array.isArray(res)
          ? res
          : res?.['data']?.['users'] ?? res?.['data'] ?? res?.['users'] ?? [];
        this.users.set(Array.isArray(list) ? list : []);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.statusMessage.set(err?.error?.message || 'Could not load users from API.');
      },
    });
  }

  openAddUserModal(): void {
    this.newUserName = '';
    this.newUserEmail = '';
    this.newUserPassword = 'Password123!';
    this.newUserRole = 'user';
    this.statusMessage.set(null);
    this.showAddUserModal.set(true);
  }

  closeAddUserModal(): void {
    this.showAddUserModal.set(false);
  }

  submitNewUser(): void {
    const name = this.newUserName.trim();
    const email = this.newUserEmail.trim();
    const password = this.newUserPassword.trim() || 'Password123!';
    const role = this.newUserRole;

    if (!name || !email) {
      this.statusMessage.set('Name and email are required.');
      return;
    }

    const payload = { name, email, password, role };

    this.http.post<Record<string, any>>(`${this.apiBase}/users`, payload).subscribe({
      next: () => {
        this.showAddUserModal.set(false);
        this.statusMessage.set(`Added user ${email}.`);
        this.loadUsers();
      },
      error: (err) => {
        if (err?.status === 404 || err?.status === 405) {
          this.http.post<Record<string, any>>(`${this.apiBase}/auth/register`, payload).subscribe({
            next: () => {
              this.showAddUserModal.set(false);
              this.statusMessage.set(`Registered user ${email}.`);
              this.loadUsers();
            },
            error: (regErr) => {
              this.statusMessage.set(regErr?.error?.message || 'Failed to add user.');
            },
          });
          return;
        }
        this.statusMessage.set(err?.error?.message || 'Failed to add user.');
      },
    });
  }

  changeRole(user: ManagedUser, nextRoleLabel: string): void {
    const role = nextRoleLabel.toLowerCase() === 'admin' ? 'admin' : 'user';
    this.http
      .patch<Record<string, any>>(`${this.apiBase}/users/${user.id}/role`, { role })
      .subscribe({
        next: () => {
          this.statusMessage.set(`Updated ${this.getUserDisplayName(user)} to ${nextRoleLabel}.`);
          this.loadUsers();
        },
        error: () => {
          this.http
            .patch<Record<string, any>>(`${this.apiBase}/users/${user.id}`, { role })
            .subscribe({
              next: () => {
                this.statusMessage.set(
                  `Updated ${this.getUserDisplayName(user)} to ${nextRoleLabel}.`
                );
                this.loadUsers();
              },
              error: (err) => {
                this.statusMessage.set(err?.error?.message || 'Could not update user role.');
              },
            });
        },
      });
  }

  disableUser(user: ManagedUser): void {
    if (this.isProtected(user)) return;

    this.http
      .patch<Record<string, any>>(`${this.apiBase}/users/${user.id}/disable`, { disabled: true })
      .subscribe({
        next: () => {
          this.statusMessage.set(`Disabled ${this.getUserDisplayName(user)}.`);
          this.loadUsers();
        },
        error: () => {
          this.http
            .patch<Record<string, any>>(`${this.apiBase}/users/${user.id}`, {
              disabled: true,
              isActive: false,
            })
            .subscribe({
              next: () => {
                this.statusMessage.set(`Disabled ${this.getUserDisplayName(user)}.`);
                this.loadUsers();
              },
              error: (err) => {
                this.statusMessage.set(err?.error?.message || 'Could not disable user.');
              },
            });
        },
      });
  }

  formatRole(role?: string): 'Admin' | 'User' {
    return (role || '').toLowerCase() === 'admin' ? 'Admin' : 'User';
  }

  logout(): void {
    this.auth.logout();
  }
}