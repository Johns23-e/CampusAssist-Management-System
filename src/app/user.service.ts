import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import type { User } from './models';

export interface AdminUser extends User {
  email?: string;
  studentId?: string;
  is_active?: number;
  created_at?: string;
}

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private readonly apiUrl = '/api';

  constructor(private http: HttpClient) {}

  getUsers(params?: {
    search?: string;
    role?: 'STUDENT' | 'ADMIN';
    active?: '0' | '1';
  }): Observable<AdminUser[]> {
    return this.http.get<AdminUser[]>(`${this.apiUrl}/admin/users`, { params });
  }

  createAdmin(payload: { fullName: string; email: string; password: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/admin/users`, { ...payload, role: 'ADMIN' });
  }

  updateUser(
    id: number,
    payload: { role?: 'STUDENT' | 'ADMIN'; isActive?: boolean },
  ): Observable<any> {
    return this.http.patch(`${this.apiUrl}/admin/users/${id}`, payload);
  }
}

