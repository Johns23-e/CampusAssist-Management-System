import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FormsModule, CommonModule],
  templateUrl: './app.html',
  styleUrls: ['./app.css']
})
export class App {

  username = '';
  password = '';
  passwordVisible = false;
  message = '';

  login() {
    const rule = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;

    if (!rule.test(this.password)) {
      this.message = "Password must include uppercase, lowercase, and a number!";
      return;
    }

    this.message = `Welcome back, ${this.username}! Your ride awaits. 🏍🔥`;
  }

  togglePassword() {
    this.passwordVisible = !this.passwordVisible;
  }
}