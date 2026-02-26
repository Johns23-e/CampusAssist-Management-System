import { Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { interval, Subscription } from 'rxjs';
import { AuthService } from './auth.service';
import { ComplaintService } from './complaint.service';
import type { Complaint, User } from './models';
import { PLATFORM_ID } from '@angular/core';

@Component({
  standalone: true,
  selector: 'app-student-dashboard',
  imports: [CommonModule, FormsModule],
  templateUrl: './student-dashboard.component.html',
  styleUrls: ['./app.css'],
})
export class StudentDashboardComponent implements OnInit, OnDestroy {
  currentUser?: User;

  complaintTitle = '';
  complaintDescription = '';
  complaintPriority: Complaint['priority'] = 'MEDIUM';
  complaintFiles: File[] = [];

  complaints: Complaint[] = [];
  isLoadingComplaints = false;
  complaintError = '';

  private complaintsPollingSub?: Subscription;
  private readonly isBrowser: boolean;

  constructor(
    private authService: AuthService,
    private complaintService: ComplaintService,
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
    if (user.role !== 'STUDENT') {
      this.router.navigate(['/admin']);
      return;
    }
    this.currentUser = user;
    this.loadComplaints();
    this.startComplaintsPolling();
  }

  ngOnDestroy(): void {
    this.stopComplaintsPolling();
  }

  logout(): void {
    this.authService.logout();
    this.stopComplaintsPolling();
    this.router.navigate(['/login']);
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files) return;
    this.complaintFiles = Array.from(input.files);
  }

  submitComplaint(): void {
    if (!this.currentUser) {
      this.complaintError = 'Only students can submit complaints.';
      return;
    }
    if (!this.complaintTitle.trim() || !this.complaintDescription.trim()) {
      this.complaintError = 'Please provide a title and description.';
      return;
    }

    this.complaintError = '';
    const payload: Complaint = {
      title: this.complaintTitle.trim(),
      description: this.complaintDescription.trim(),
      priority: this.complaintPriority || 'MEDIUM',
    };

    this.complaintService.createComplaint(payload, this.complaintFiles).subscribe({
      next: () => {
        this.complaintTitle = '';
        this.complaintDescription = '';
        this.complaintPriority = 'MEDIUM';
        this.complaintFiles = [];
        this.loadComplaints();
      },
      error: () => {
        this.complaintError = 'Could not submit your complaint. Please try again.';
      },
    });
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

