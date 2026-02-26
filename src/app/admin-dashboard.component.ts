import { Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { interval, Subscription } from 'rxjs';
import { AuthService } from './auth.service';
import { ComplaintService } from './complaint.service';
import { UserService, AdminUser } from './user.service';
import { SettingsService, Department, Category } from './settings.service';
import type { Complaint, User } from './models';
import { PLATFORM_ID } from '@angular/core';

@Component({
  standalone: true,
  selector: 'app-admin-dashboard',
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-dashboard.component.html',
  styleUrls: ['./admin-dashboard.component.css'],
})
export class AdminDashboardComponent implements OnInit, OnDestroy {
  currentUser?: User;

  complaints: Complaint[] = [];
  isLoadingComplaints = false;
  complaintError = '';

  reportFrom = '';
  reportTo = '';
  reportError = '';

  // Reports (graph data)
  graphGranularity: 'day' | 'month' | 'year' = 'day';
  graphData: { period: string; total: number; resolved: number; open: number }[] = [];

  // Users
  users: AdminUser[] = [];
  usersLoading = false;
  usersError = '';
  newAdminName = '';
  newAdminEmail = '';
  newAdminPassword = '';

  // Settings
  departments: Department[] = [];
  categories: Category[] = [];
  settingsLoading = false;
  settingsError = '';
  newDepartmentName = '';
  newDepartmentCode = '';
  newCategoryName = '';
  newCategoryDescription = '';

  // UI section state
  activeSection: 'dashboard' | 'complaints' | 'reports' | 'users' | 'settings' = 'dashboard';

  private complaintsPollingSub?: Subscription;
  private readonly isBrowser: boolean;

  constructor(
    private authService: AuthService,
    private complaintService: ComplaintService,
    private userService: UserService,
    private settingsService: SettingsService,
    private router: Router,
    @Inject(PLATFORM_ID) platformId: Object,
  ) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngOnInit(): void {
    if (!this.isBrowser) {
      // Avoid redirecting during server-side rendering
      return;
    }
    const user = this.authService.getUser();
    if (!user || !this.authService.getToken()) {
      this.router.navigate(['/login']);
      return;
    }
    if (user.role !== 'ADMIN') {
      this.router.navigate(['/student']);
      return;
    }
    this.currentUser = user;
    this.loadComplaints();
    this.startComplaintsPolling();
    this.loadGraphData();
    this.loadUsers();
    this.loadSettings();
  }

  ngOnDestroy(): void {
    this.stopComplaintsPolling();
  }

  get totalComplaints(): number {
    return this.complaints.length;
  }

  get openComplaints(): number {
    return this.complaints.filter(
      (c) => c.currentStatus !== 'RESOLVED' && c.currentStatus !== 'CLOSED',
    ).length;
  }

  get resolvedComplaints(): number {
    return this.complaints.filter(
      (c) => c.currentStatus === 'RESOLVED' || c.currentStatus === 'CLOSED',
    ).length;
  }

  logout(): void {
    this.authService.logout();
    this.stopComplaintsPolling();
    this.router.navigate(['/login']);
  }

  setSection(section: 'dashboard' | 'complaints' | 'reports' | 'users' | 'settings'): void {
    this.activeSection = section;
  }

  isDashboardOrReports(): boolean {
    return this.activeSection === 'dashboard' || this.activeSection === 'reports';
  }

  loadComplaints(): void {
    this.isLoadingComplaints = true;
    this.complaintService.getMyComplaints().subscribe({
      next: (complaints) => {
        this.complaints = complaints;
        this.isLoadingComplaints = false;
      },
      error: () => {
        this.isLoadingComplaints = false;
        this.complaintError = 'Unable to load complaints.';
      },
    });
  }

  adminUpdateComplaintStatus(complaint: Complaint): void {
    if (!complaint.id || !complaint.currentStatus) {
      return;
    }

    this.complaintService
      .adminUpdateStatus(complaint.id, {
        status: complaint.currentStatus,
      })
      .subscribe({
        next: () => {
          this.loadComplaints();
        },
        error: () => {
          this.complaintError = 'Could not update complaint status.';
        },
      });
  }

  loadGraphData(): void {
    if (!this.reportFrom || !this.reportTo) {
      // default to last 7 days if not set
      const to = new Date();
      const from = new Date();
      from.setDate(to.getDate() - 7);
      this.reportTo = to.toISOString().slice(0, 10);
      this.reportFrom = from.toISOString().slice(0, 10);
    }

    this.complaintService
      .getGraphReport(this.reportFrom, this.reportTo, this.graphGranularity)
      .subscribe({
        next: (data) => {
          this.graphData = data;
        },
        error: () => {
          this.graphData = [];
        },
      });
  }

  // Users
  loadUsers(): void {
    this.usersLoading = true;
    this.usersError = '';
    this.userService.getUsers().subscribe({
      next: (users) => {
        this.users = users;
        this.usersLoading = false;
      },
      error: () => {
        this.usersLoading = false;
        this.usersError = 'Unable to load users.';
      },
    });
  }

  createAdmin(): void {
    if (!this.newAdminName.trim() || !this.newAdminEmail.trim() || !this.newAdminPassword.trim()) {
      this.usersError = 'Please provide name, email, and password.';
      return;
    }
    this.usersError = '';
    this.userService
      .createAdmin({
        fullName: this.newAdminName.trim(),
        email: this.newAdminEmail.trim(),
        password: this.newAdminPassword,
      })
      .subscribe({
        next: () => {
          this.newAdminName = '';
          this.newAdminEmail = '';
          this.newAdminPassword = '';
          this.loadUsers();
        },
        error: () => {
          this.usersError = 'Could not create admin user.';
        },
      });
  }

  toggleUserActive(user: AdminUser): void {
    if (!user.id) return;
    const nextActive = !user.is_active;
    this.userService
      .updateUser(user.id, {
        isActive: nextActive,
      })
      .subscribe({
        next: () => {
          user.is_active = nextActive ? 1 : 0;
        },
        error: () => {
          this.usersError = 'Could not update user status.';
        },
      });
  }

  // Settings
  loadSettings(): void {
    this.settingsLoading = true;
    this.settingsError = '';
    this.settingsService.getDepartments().subscribe({
      next: (departments) => {
        this.departments = departments;
        this.settingsService.getCategories().subscribe({
          next: (categories) => {
            this.categories = categories;
            this.settingsLoading = false;
          },
          error: () => {
            this.settingsLoading = false;
            this.settingsError = 'Unable to load categories.';
          },
        });
      },
      error: () => {
        this.settingsLoading = false;
        this.settingsError = 'Unable to load departments.';
      },
    });
  }

  addDepartment(): void {
    if (!this.newDepartmentName.trim() || !this.newDepartmentCode.trim()) {
      this.settingsError = 'Please provide department name and code.';
      return;
    }
    this.settingsError = '';
    this.settingsService
      .createDepartment({
        name: this.newDepartmentName.trim(),
        code: this.newDepartmentCode.trim(),
      })
      .subscribe({
        next: () => {
          this.newDepartmentName = '';
          this.newDepartmentCode = '';
          this.loadSettings();
        },
        error: () => {
          this.settingsError = 'Could not create department.';
        },
      });
  }

  addCategory(): void {
    if (!this.newCategoryName.trim()) {
      this.settingsError = 'Please provide category name.';
      return;
    }
    this.settingsError = '';
    this.settingsService
      .createCategory({
        name: this.newCategoryName.trim(),
        description: this.newCategoryDescription || undefined,
      })
      .subscribe({
        next: () => {
          this.newCategoryName = '';
          this.newCategoryDescription = '';
          this.loadSettings();
        },
        error: () => {
          this.settingsError = 'Could not create category.';
        },
      });
  }

  downloadReport(format: 'csv' | 'pdf'): void {
    this.reportError = '';
    if (!this.reportFrom || !this.reportTo) {
      this.reportError = 'Please select a start and end date.';
      return;
    }

    this.complaintService
      .downloadReport(this.reportFrom, this.reportTo, format)
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download =
            format === 'csv' ? 'complaints-report.csv' : 'complaints-report.pdf';
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => {
          this.reportError = 'Could not download report.';
        },
      });
  }

  private startComplaintsPolling(): void {
    this.stopComplaintsPolling();
    this.complaintsPollingSub = interval(20000).subscribe(() => this.loadComplaints());
  }

  private stopComplaintsPolling(): void {
    if (this.complaintsPollingSub) {
      this.complaintsPollingSub.unsubscribe();
      this.complaintsPollingSub = undefined;
    }
  }
}

