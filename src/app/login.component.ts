import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID } from '@angular/core';
import { AuthService } from './auth.service';
import type { User } from './models';

@Component({
  standalone: true,
  selector: 'app-login',
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrls: ['./app.css'],
})
export class LoginComponent {
  username = '';
  password = '';
  passwordVisible = false;
  message = '';
  isLoggingIn = false;
  private readonly isBrowser: boolean;

  constructor(
    private authService: AuthService,
    private router: Router,
    @Inject(PLATFORM_ID) platformId: Object,
  ) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  login(): void {
    this.message = '';
    if (!this.username.trim() || !this.password.trim()) {
      this.message = 'Please enter your Student ID (or email) and password.';
      return;
    }

    this.isLoggingIn = true;
    this.authService.login(this.username.trim(), this.password).subscribe({
      next: (res) => {
        this.isLoggingIn = false;
        this.password = '';
        this.navigateToDashboard(res.user);
      },
      error: () => {
        this.isLoggingIn = false;
        this.message = 'Login failed. Please check your credentials.';
      },
    });
  }

  private navigateToDashboard(user: User): void {
    const path = user.role === 'ADMIN' ? '/admin/dashboard' : '/student/dashboard';
    if (!this.isBrowser) return;
    this.router.navigateByUrl(path);
  }
}

