import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';

export interface TaskItem {
  id: number | string;
  title: string;
  description?: string | null;
  assigneeName?: string | null;
  assigneeEmail?: string | null;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Pending' | 'Done';
  dueDate?: string | null;
  disabled?: boolean;
}

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './tasks.component.html',
  styleUrl: './tasks.component.css',
})
export class TasksComponent implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  private readonly storageKey = 'app_tasks_cache';

  tasks = signal<TaskItem[]>(this.readTasksFromStorage());
  currentUserName = signal('User');
  currentUserRole = signal('User');

  search = signal('');
  statusFilter = signal<'All' | 'Pending' | 'Done'>('All');
  priorityFilter = signal('All');
  userFilter = signal('All');
  stateFilter = signal<'All' | 'Active' | 'Disabled'>('All');
  summaryText = signal<string | null>(null);

  private get apiBase(): string {
    const base = environment.apiUrl.replace(/\/+$/, '');
    return base.endsWith('/api') ? base : `${base}/api`;
  }

  isAdmin = computed(() => this.auth.isAdmin());

  totalCount = computed(() => this.tasks().length);
  pendingCount = computed(() => this.tasks().filter((t) => t.status === 'Pending').length);
  doneCount = computed(() => this.tasks().filter((t) => t.status === 'Done').length);
  disabledCount = computed(() => this.tasks().filter((t) => !!t.disabled).length);

  uniqueAssignees = computed(() => {
    const names = this.tasks()
      .map((t) => t.assigneeName || t.assigneeEmail || '')
      .filter((v): v is string => !!v.trim());
    return Array.from(new Set(names));
  });

  filteredTasks = computed(() => {
    const q = this.search().toLowerCase().trim();
    const st = this.statusFilter();
    const pr = this.priorityFilter();
    const usr = this.userFilter();
    const state = this.stateFilter();

    return this.tasks().filter((t) => {
      const assigneeLabel = t.assigneeName || t.assigneeEmail || '';
      const matchesQuery =
        !q ||
        t.title.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        (t.assigneeName || '').toLowerCase().includes(q) ||
        (t.assigneeEmail || '').toLowerCase().includes(q) ||
        String(t.id).includes(q);

      const matchesStatus = st === 'All' || t.status === st;
      const matchesPriority = pr === 'All' || t.priority === pr;
      const matchesUser = usr === 'All' || assigneeLabel === usr;
      const matchesState =
        state === 'All' ||
        (state === 'Disabled' && !!t.disabled) ||
        (state === 'Active' && !t.disabled);

      return matchesQuery && matchesStatus && matchesPriority && matchesUser && matchesState;
    });
  });

  ngOnInit(): void {
    const cached = this.auth.currentUser();
    if (cached) {
      this.currentUserName.set(cached.name || cached.fullName || cached.email);
      this.currentUserRole.set(this.auth.roleLabel());
    }
    this.loadCurrentUser();
    this.loadTasks();
  }

  private saveTasksToStorage(items: TaskItem[]): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }

  private readTasksFromStorage(): TaskItem[] {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  loadCurrentUser(): void {
    this.http.get<Record<string, any>>(`${this.apiBase}/auth/me`).subscribe({
      next: (res) => {
        const profile = res?.['data']?.['user'] ?? res?.['user'] ?? res?.['data'] ?? res;
        if (profile && typeof profile === 'object') {
          this.auth.setUser(profile);
        }
        const name = profile?.name || profile?.fullName;
        if (name) this.currentUserName.set(name);
        this.currentUserRole.set(this.auth.roleLabel());
      },
    });
  }

  loadTasks(): void {
    const cachedTasks = this.readTasksFromStorage();
    this.http.get<Record<string, any>>(`${this.apiBase}/tasks`).subscribe({
      next: (res) => {
        const list = Array.isArray(res)
          ? res
          : res?.['data']?.['tasks'] ?? res?.['data'] ?? res?.['tasks'] ?? [];
        const validList = Array.isArray(list) ? list : [];

        if (validList.length > 0) {
          this.tasks.set(validList);
          this.saveTasksToStorage(validList);
        } else if (cachedTasks.length > 0) {
          this.tasks.set(cachedTasks);
        } else {
          this.tasks.set([]);
        }
      },
      error: () => {
        this.tasks.set(cachedTasks);
      },
    });
  }

  openNewTask(): void {
    const title = prompt('Task title:');
    if (!title || !title.trim()) return;
    const description = prompt('Description (optional):') || '';
    const priorityInput = prompt('Priority (High / Medium / Low):', 'Medium');
    const priority: 'High' | 'Medium' | 'Low' =
      priorityInput === 'High' || priorityInput === 'Low' ? priorityInput : 'Medium';

    const newTaskPayload = {
      title: title.trim(),
      description: description.trim() || null,
      assigneeName: this.currentUserName(),
      priority,
      status: 'Pending' as const,
      disabled: false,
    };

    const localTask: TaskItem = {
      id: Date.now(),
      ...newTaskPayload,
    };

    this.http.post<Record<string, any>>(`${this.apiBase}/tasks`, newTaskPayload).subscribe({
      next: (res) => {
        const created =
          res?.['data']?.['task'] ?? res?.['task'] ?? res?.['data'] ?? res;
        const createdTask: TaskItem =
          created && typeof created === 'object' && created['id']
            ? { ...localTask, ...created }
            : localTask;

        this.tasks.update((list) => {
          const updated = [createdTask, ...list.filter((t) => t.id !== createdTask.id)];
          this.saveTasksToStorage(updated);
          return updated;
        });
        this.summaryText.set(null);
      },
      error: () => {
        this.tasks.update((list) => {
          const updated = [localTask, ...list];
          this.saveTasksToStorage(updated);
          return updated;
        });
        this.summaryText.set('Saved task locally (persists across refreshes).');
      },
    });
  }

  editTask(task: TaskItem): void {
    const nextTitle = prompt('Edit task title:', task.title);
    if (!nextTitle || !nextTitle.trim()) return;
    const nextDesc = prompt('Edit description:', task.description || '') ?? '';

    const applyLocalEdit = () => {
      this.tasks.update((list) => {
        const updated = list.map((item) =>
          item.id === task.id
            ? { ...item, title: nextTitle.trim(), description: nextDesc.trim() || null }
            : item
        );
        this.saveTasksToStorage(updated);
        return updated;
      });
    };

    this.http
      .patch<Record<string, any>>(`${this.apiBase}/tasks/${task.id}`, {
        title: nextTitle.trim(),
        description: nextDesc.trim() || null,
      })
      .subscribe({
        next: () => applyLocalEdit(),
        error: () => applyLocalEdit(),
      });
  }

  toggleDone(task: TaskItem): void {
    const nextStatus: 'Pending' | 'Done' = task.status === 'Done' ? 'Pending' : 'Done';

    const applyStatusToggle = () => {
      this.tasks.update((list) => {
        const updated = list.map((item) =>
          item.id === task.id ? { ...item, status: nextStatus } : item
        );
        this.saveTasksToStorage(updated);
        return updated;
      });
    };

    this.http
      .patch<Record<string, any>>(`${this.apiBase}/tasks/${task.id}`, { status: nextStatus })
      .subscribe({
        next: () => applyStatusToggle(),
        error: () => applyStatusToggle(),
      });
  }

  disableTask(task: TaskItem): void {
    const applyDisable = () => {
      this.tasks.update((list) => {
        const updated = list.map((item) =>
          item.id === task.id ? { ...item, disabled: true } : item
        );
        this.saveTasksToStorage(updated);
        return updated;
      });
    };

    this.http
      .patch<Record<string, any>>(`${this.apiBase}/tasks/${task.id}`, { disabled: true })
      .subscribe({
        next: () => applyDisable(),
        error: () => applyDisable(),
      });
  }

  summarizeWithAi(): void {
    this.summaryText.set(
      `AI Summary: ${this.totalCount()} total tasks (${this.pendingCount()} Pending, ${this.doneCount()} Done, ${this.disabledCount()} Disabled).`
    );
  }

  logout(): void {
    this.auth.logout();
  }
}