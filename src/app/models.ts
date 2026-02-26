export type UserRole = 'STUDENT' | 'ADMIN';

export interface User {
  id: number;
  fullName: string;
  email?: string;
  studentId?: string;
  role: UserRole;
}

export interface Complaint {
  id?: number;
  studentId?: number;
  title: string;
  description: string;
  categoryId?: number | null;
  departmentId?: number | null;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
  currentStatus?: string;
  createdAt?: string;
}

