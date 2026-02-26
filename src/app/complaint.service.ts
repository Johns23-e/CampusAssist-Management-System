import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import type { Complaint } from './models';

@Injectable({
  providedIn: 'root',
})
export class ComplaintService {
  private readonly apiUrl = '/api';

  constructor(private http: HttpClient) {}

  getMyComplaints(): Observable<Complaint[]> {
    return this.http.get<Complaint[]>(`${this.apiUrl}/complaints`);
  }

  createComplaint(complaint: Complaint, files: File[]): Observable<any> {
    const formData = new FormData();
    formData.append('title', complaint.title);
    formData.append('description', complaint.description);
    if (complaint.categoryId != null) {
      formData.append('categoryId', String(complaint.categoryId));
    }
    if (complaint.departmentId != null) {
      formData.append('departmentId', String(complaint.departmentId));
    }
    if (complaint.priority) {
      formData.append('priority', complaint.priority);
    }
    files.forEach((file) => formData.append('files', file));

    return this.http.post(`${this.apiUrl}/complaints`, formData);
  }

  adminUpdateStatus(
    id: number,
    payload: { status: string; comment?: string; assignedTo?: number | null },
  ): Observable<any> {
    return this.http.patch(`${this.apiUrl}/admin/complaints/${id}/status`, payload);
  }

  downloadReport(
    from: string,
    to: string,
    format: 'csv' | 'pdf',
  ): Observable<Blob> {
    const params = { from, to, format };
    return this.http.get<Blob>(`${this.apiUrl}/reports/complaints`, {
      params,
      responseType: 'blob' as 'json',
    });
  }

  getGraphReport(
    from: string,
    to: string,
    granularity: 'day' | 'month' | 'year',
  ): Observable<{ period: string; total: number; resolved: number; open: number }[]> {
    const params = { from, to, granularity };
    return this.http.get<{ period: string; total: number; resolved: number; open: number }[]>(
      `${this.apiUrl}/reports/complaints-graph`,
      { params },
    );
  }
}

