import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Department {
  id: number;
  name: string;
  code: string;
}

export interface Category {
  id: number;
  name: string;
  description?: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class SettingsService {
  private readonly apiUrl = '/api';

  constructor(private http: HttpClient) {}

  // Departments
  getDepartments(): Observable<Department[]> {
    return this.http.get<Department[]>(`${this.apiUrl}/admin/departments`);
  }

  createDepartment(payload: { name: string; code: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/admin/departments`, payload);
  }

  updateDepartment(id: number, payload: Partial<Department>): Observable<any> {
    return this.http.patch(`${this.apiUrl}/admin/departments/${id}`, payload);
  }

  deleteDepartment(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/admin/departments/${id}`);
  }

  // Categories
  getCategories(): Observable<Category[]> {
    return this.http.get<Category[]>(`${this.apiUrl}/admin/categories`);
  }

  createCategory(payload: { name: string; description?: string | null }): Observable<any> {
    return this.http.post(`${this.apiUrl}/admin/categories`, payload);
  }

  updateCategory(id: number, payload: Partial<Category>): Observable<any> {
    return this.http.patch(`${this.apiUrl}/admin/categories/${id}`, payload);
  }

  deleteCategory(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/admin/categories/${id}`);
  }
}

