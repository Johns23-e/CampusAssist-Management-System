-- DATABASE & USER SETUP
-- Run this as a MySQL user that has permission to create databases and users (e.g. root)

-- Create database
CREATE DATABASE IF NOT EXISTS campusassist
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE campusassist;

-- Create dedicated DB user (adjust password if you like)
CREATE USER IF NOT EXISTS 'campusassist'@'localhost' IDENTIFIED BY 'StrongPassword123!';
GRANT ALL PRIVILEGES ON campusassist.* TO 'campusassist'@'localhost';
FLUSH PRIVILEGES;

-- TABLES

-- Users table (students + admins)
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(20),
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('STUDENT','ADMIN') NOT NULL,
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Departments
CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(20) NOT NULL UNIQUE
);

-- Categories
CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255)
);

-- Complaints
CREATE TABLE IF NOT EXISTS complaints (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  title VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  category_id INT NULL,
  department_id INT NULL,
  current_status ENUM('PENDING','IN_REVIEW','IN_PROGRESS','RESOLVED','CLOSED')
    DEFAULT 'PENDING',
  priority ENUM('LOW','MEDIUM','HIGH') DEFAULT 'MEDIUM',
  assigned_to INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_complaints_student
    FOREIGN KEY (student_id) REFERENCES users(id),
  CONSTRAINT fk_complaints_category
    FOREIGN KEY (category_id) REFERENCES categories(id),
  CONSTRAINT fk_complaints_department
    FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_complaints_assigned_to
    FOREIGN KEY (assigned_to) REFERENCES users(id)
);

-- Complaint status history
CREATE TABLE IF NOT EXISTS complaint_status_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  complaint_id INT NOT NULL,
  status ENUM('PENDING','IN_REVIEW','IN_PROGRESS','RESOLVED','CLOSED') NOT NULL,
  changed_by INT NULL,
  comment TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_history_complaint
    FOREIGN KEY (complaint_id) REFERENCES complaints(id),
  CONSTRAINT fk_history_changed_by
    FOREIGN KEY (changed_by) REFERENCES users(id)
);

-- Attachments
CREATE TABLE IF NOT EXISTS attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  complaint_id INT NOT NULL,
  file_name VARCHAR(255),
  file_path VARCHAR(255),
  file_type VARCHAR(100),
  uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_attachments_complaint
    FOREIGN KEY (complaint_id) REFERENCES complaints(id)
);

-- SEED DATA

-- Departments
INSERT INTO departments (name, code) VALUES
  ('Information Technology Department', 'IT'),
  ('Registrar''s Office', 'REG'),
  ('Finance Office', 'FIN')
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- Categories
INSERT INTO categories (name, description) VALUES
  ('Academic', 'Grade concerns, subject issues, schedules'),
  ('Facilities', 'Classroom, laboratory, or campus facilities'),
  ('Finance', 'Tuition, payments, or billing concerns'),
  ('Others', 'Other types of complaints')
ON DUPLICATE KEY UPDATE description = VALUES(description);

-- Users (one admin, one student)
-- Passwords (bcrypt, cost 10):
--   Admin password:   Admin123!
--   Student password: Student123!
INSERT INTO users (student_id, full_name, email, password_hash, role)
VALUES
  (NULL,
   'CampusAssist Administrator',
   'admin@campusassist.local',
   '$2b$10$sMgySNpSn5SFNIx9Q.T6NeO3Gs0PqE8Ich5jTVSAkc2ohkmSsAwt6', -- Admin123!
   'ADMIN'
  ),
  ('2023-00001',
   'Sample Student',
   'student@campusassist.local',
   '$2b$10$D517PKTZvniqTkLSOeHLZOMw0As49OcRJ69EeJIuKnZBZKiGjIhju', -- Student123!
   'STUDENT'
  )
ON DUPLICATE KEY UPDATE
  full_name = VALUES(full_name),
  password_hash = VALUES(password_hash),
  role = VALUES(role);