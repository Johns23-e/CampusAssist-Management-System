import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { join } from 'node:path';
import fs from 'node:fs';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

// --- Basic middleware for JSON, forms and uploads ---
app.use(express.json());
app.use(
  express.urlencoded({
    extended: true,
  }),
);

const uploadsDir = join(import.meta.dirname, '../uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const upload = multer({
  dest: uploadsDir,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
});

app.use('/uploads', express.static(uploadsDir));

// --- Database (MySQL) connection pool ---
const dbPool = mysql.createPool({
  host: process.env['DB_HOST'] || 'localhost',
  user: process.env['DB_USER'] || 'root',
  password: process.env['DB_PASSWORD'] || '',
  database: process.env['DB_NAME'] || 'campusassist',
  port: Number(process.env['DB_PORT'] || 3306),
  waitForConnections: true,
  connectionLimit: 10,
});

// --- Auth helpers (JWT) ---
const JWT_SECRET = process.env['JWT_SECRET'] || 'dev-secret-change-me';

interface AuthUser {
  id: number;
  role: 'STUDENT' | 'ADMIN';
  fullName: string;
}

interface AuthRequest extends Request {
  user?: AuthUser;
}

function extractToken(req: Request): string | null {
  const header = req.headers['authorization'];
  if (!header) return null;
  const [type, token] = header.split(' ');
  if (type !== 'Bearer' || !token) return null;
  return token;
}

function authMiddleware(req: AuthRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ message: 'Missing authorization token' });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthUser & { iat: number; exp: number };
    req.user = {
      id: decoded.id,
      role: decoded.role,
      fullName: decoded.fullName,
    };
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
    return;
  }
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'ADMIN') {
    res.status(403).json({ message: 'Admin access required' });
    return;
  }
  next();
}

// --- API endpoints ---

// Login for both students and admins (identifier can be email or student_id)
app.post('/api/auth/login', async (req: Request, res: Response): Promise<void> => {
  const { identifier, password } = req.body as { identifier?: string; password?: string };

  if (!identifier || !password) {
    res.status(400).json({ message: 'Identifier and password are required' });
    return;
  }

  try {
    const [rows] = await dbPool.query(
      `SELECT id, full_name, email, student_id, password_hash, role
       FROM users
       WHERE email = ? OR student_id = ?
       LIMIT 1`,
      [identifier, identifier],
    );

    const user = (rows as any[])[0];

    if (!user) {
      res.status(401).json({ message: 'Invalid credentials' });
      return;
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      res.status(401).json({ message: 'Invalid credentials' });
      return;
    }

    const payload: AuthUser = {
      id: user.id,
      role: user.role,
      fullName: user.full_name,
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });

    res.json({
      token,
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        studentId: user.student_id,
        role: user.role,
      },
    });
    return;
  } catch (error) {
    console.error('Login error', error);
    res.status(500).json({ message: 'Error logging in' });
    return;
  }
});

// Get complaints for the current user (student sees only own, admin sees all)
app.get(
  '/api/complaints',
  authMiddleware,
  async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }

    if (req.user.role === 'STUDENT') {
      const [rows] = await dbPool.query(
        `SELECT c.*
         FROM complaints c
         WHERE c.student_id = ?
         ORDER BY c.created_at DESC`,
        [req.user.id],
      );
      res.json(rows);
      return;
    }

    // Admin: return all complaints (basic version)
    const [rows] = await dbPool.query(
      `SELECT c.*, u.full_name AS student_name
       FROM complaints c
       JOIN users u ON c.student_id = u.id
       ORDER BY c.created_at DESC`,
    );
    res.json(rows);
    return;
  } catch (error) {
    console.error('Error fetching complaints', error);
    res.status(500).json({ message: 'Error fetching complaints' });
    return;
  }
});

// Create a new complaint with optional file attachments (student only)
app.post(
  '/api/complaints',
  authMiddleware,
  upload.array('files', 5),
  async (req: AuthRequest, res: Response): Promise<void> => {
    if (!req.user || req.user.role !== 'STUDENT') {
      res.status(403).json({ message: 'Only students can create complaints' });
      return;
    }

    const { title, description, categoryId, departmentId, priority } = req.body as {
      title?: string;
      description?: string;
      categoryId?: string;
      departmentId?: string;
      priority?: string;
    };

    if (!title || !description) {
      res.status(400).json({ message: 'Title and description are required' });
      return;
    }

    const files = ((req as any).files || []) as any[];

    const connection = await dbPool.getConnection();
    try {
      await connection.beginTransaction();

      const [result] = await connection.query(
        `INSERT INTO complaints
         (student_id, title, description, category_id, department_id, priority)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          req.user.id,
          title,
          description,
          categoryId ? Number(categoryId) : null,
          departmentId ? Number(departmentId) : null,
          priority || 'MEDIUM',
        ],
      );

      const insertResult = result as mysql.ResultSetHeader;
      const complaintId = insertResult.insertId;

      if (files.length > 0) {
        const attachmentValues = files.map((file) => [
          complaintId,
          file.originalname,
          file.filename,
          file.mimetype,
        ]);

        await connection.query(
          `INSERT INTO attachments (complaint_id, file_name, file_path, file_type)
           VALUES ?`,
          [attachmentValues],
        );
      }

      await connection.commit();

      res.status(201).json({ id: complaintId, message: 'Complaint created successfully' });
      return;
    } catch (error) {
      await connection.rollback();
      console.error('Error creating complaint', error);
      res.status(500).json({ message: 'Error creating complaint' });
    } finally {
      connection.release();
    }
  },
);

// Admin: update complaint status and assignment
app.patch(
  '/api/admin/complaints/:id/status',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const complaintId = Number(req.params['id']);
    const { status, comment, assignedTo } = req.body as {
      status?: string;
      comment?: string;
      assignedTo?: number;
    };

    if (!status) {
      res.status(400).json({ message: 'Status is required' });
      return;
    }

    const connection = await dbPool.getConnection();
    try {
      await connection.beginTransaction();

      await connection.query(
        `UPDATE complaints
         SET current_status = ?, assigned_to = ?, updated_at = NOW()
         WHERE id = ?`,
        [status, assignedTo || null, complaintId],
      );

      await connection.query(
        `INSERT INTO complaint_status_history
         (complaint_id, status, changed_by, comment)
         VALUES (?, ?, ?, ?)`,
        [complaintId, status, req.user?.id || null, comment || null],
      );

      await connection.commit();

      res.json({ message: 'Status updated successfully' });
      return;
    } catch (error) {
      await connection.rollback();
      console.error('Error updating complaint status', error);
      res.status(500).json({ message: 'Error updating complaint status' });
    } finally {
      connection.release();
    }
  },
);

// Admin: simple CSV report of complaints between two dates
app.get(
  '/api/reports/complaints',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { from, to, format } = req.query as {
      from?: string;
      to?: string;
      format?: string;
    };

    if (!from || !to) {
      res.status(400).json({ message: 'from and to query params are required' });
      return;
    }

    try {
      const [rows] = await dbPool.query(
        `SELECT c.id, u.full_name AS student, c.title, c.current_status, c.priority, c.created_at
         FROM complaints c
         JOIN users u ON c.student_id = u.id
         WHERE c.created_at BETWEEN ? AND ?
         ORDER BY c.created_at DESC`,
        [from, to],
      );

      const header = 'ID,Student,Title,Status,Priority,Created At\n';
      const csvBody = (rows as any[])
        .map((r) => {
          const safeStudent = String(r.student).replace(/"/g, '""');
          const safeTitle = String(r.title).replace(/"/g, '""');
          const createdAt =
            r.created_at instanceof Date
              ? r.created_at.toISOString()
              : String(r.created_at);
          return `${r.id},"${safeStudent}","${safeTitle}",${r.current_status},${r.priority},${createdAt}`;
        })
        .join('\n');

      const csv = header + csvBody;

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="complaints-report.csv"',
      );
      res.send(csv);
    } catch (error) {
      console.error('Error generating report', error);
      res.status(500).json({ message: 'Error generating report' });
    }
  },
);

// Admin: aggregated complaints report for graphs (day / month / year)
app.get(
  '/api/reports/complaints-graph',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { from, to, granularity } = req.query as {
      from?: string;
      to?: string;
      granularity?: 'day' | 'month' | 'year';
    };

    if (!from || !to) {
      res.status(400).json({ message: 'from and to query params are required' });
      return;
    }

    const unit = granularity || 'day';
    let groupExpr = 'DATE(c.created_at)';
    let labelExpr = 'DATE(c.created_at)';

    if (unit === 'month') {
      groupExpr = "DATE_FORMAT(c.created_at, '%Y-%m')";
      labelExpr = groupExpr;
    } else if (unit === 'year') {
      groupExpr = 'YEAR(c.created_at)';
      labelExpr = 'YEAR(c.created_at)';
    }

    try {
      const [rows] = await dbPool.query(
        `
        SELECT
          ${labelExpr} AS period,
          COUNT(*) AS total,
          SUM(c.current_status IN ('RESOLVED','CLOSED')) AS resolved,
          SUM(c.current_status NOT IN ('RESOLVED','CLOSED')) AS open
        FROM complaints c
        WHERE c.created_at BETWEEN ? AND ?
        GROUP BY ${groupExpr}
        ORDER BY ${groupExpr} ASC
      `,
        [from, to],
      );

      res.json(rows);
    } catch (error) {
      console.error('Error generating graph report', error);
      res.status(500).json({ message: 'Error generating graph report' });
    }
  },
);

// --- Admin: users management ---

app.get(
  '/api/admin/users',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { search, role, active } = req.query as {
      search?: string;
      role?: 'STUDENT' | 'ADMIN';
      active?: '0' | '1';
    };

    const conditions: string[] = [];
    const params: any[] = [];

    if (search) {
      conditions.push('(full_name LIKE ? OR email LIKE ? OR student_id LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    if (role) {
      conditions.push('role = ?');
      params.push(role);
    }
    if (active === '0' || active === '1') {
      conditions.push('is_active = ?');
      params.push(Number(active));
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    try {
      const [rows] = await dbPool.query(
        `
        SELECT id, student_id, full_name, email, role, is_active, created_at
        FROM users
        ${where}
        ORDER BY created_at DESC
      `,
        params,
      );
      res.json(rows);
    } catch (error) {
      console.error('Error fetching users', error);
      res.status(500).json({ message: 'Error fetching users' });
    }
  },
);

app.post(
  '/api/admin/users',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { fullName, email, password, role } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      role?: 'STUDENT' | 'ADMIN';
    };

    if (!fullName || !email || !password) {
      res.status(400).json({ message: 'fullName, email and password are required' });
      return;
    }

    const effectiveRole = role || 'ADMIN';

    try {
      const hash = await bcrypt.hash(password, 10);
      await dbPool.query(
        `
        INSERT INTO users (student_id, full_name, email, password_hash, role)
        VALUES (NULL, ?, ?, ?, ?)
      `,
        [fullName, email, hash, effectiveRole],
      );
      res.status(201).json({ message: 'User created successfully' });
    } catch (error) {
      console.error('Error creating user', error);
      res.status(500).json({ message: 'Error creating user' });
    }
  },
);

app.patch(
  '/api/admin/users/:id',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = Number(req.params['id']);
    const { role, isActive } = req.body as {
      role?: 'STUDENT' | 'ADMIN';
      isActive?: boolean;
    };

    if (!role && typeof isActive === 'undefined') {
      res.status(400).json({ message: 'Nothing to update' });
      return;
    }

    const fields: string[] = [];
    const params: any[] = [];

    if (role) {
      fields.push('role = ?');
      params.push(role);
    }
    if (typeof isActive !== 'undefined') {
      fields.push('is_active = ?');
      params.push(isActive ? 1 : 0);
    }

    params.push(userId);

    try {
      await dbPool.query(
        `
        UPDATE users
        SET ${fields.join(', ')}
        WHERE id = ?
      `,
        params,
      );
      res.json({ message: 'User updated successfully' });
    } catch (error) {
      console.error('Error updating user', error);
      res.status(500).json({ message: 'Error updating user' });
    }
  },
);

// --- Admin: departments & categories settings ---

app.get(
  '/api/admin/departments',
  authMiddleware,
  requireAdmin,
  async (_req: AuthRequest, res: Response): Promise<void> => {
    try {
      const [rows] = await dbPool.query('SELECT * FROM departments ORDER BY name');
      res.json(rows);
    } catch (error) {
      console.error('Error fetching departments', error);
      res.status(500).json({ message: 'Error fetching departments' });
    }
  },
);

app.post(
  '/api/admin/departments',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { name, code } = req.body as { name?: string; code?: string };
    if (!name || !code) {
      res.status(400).json({ message: 'name and code are required' });
      return;
    }
    try {
      await dbPool.query('INSERT INTO departments (name, code) VALUES (?, ?)', [name, code]);
      res.status(201).json({ message: 'Department created successfully' });
    } catch (error) {
      console.error('Error creating department', error);
      res.status(500).json({ message: 'Error creating department' });
    }
  },
);

app.patch(
  '/api/admin/departments/:id',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const id = Number(req.params['id']);
    const { name, code } = req.body as { name?: string; code?: string };

    const fields: string[] = [];
    const params: any[] = [];
    if (name) {
      fields.push('name = ?');
      params.push(name);
    }
    if (code) {
      fields.push('code = ?');
      params.push(code);
    }
    if (!fields.length) {
      res.status(400).json({ message: 'Nothing to update' });
      return;
    }
    params.push(id);

    try {
      await dbPool.query(
        `UPDATE departments SET ${fields.join(', ')} WHERE id = ?`,
        params,
      );
      res.json({ message: 'Department updated successfully' });
    } catch (error) {
      console.error('Error updating department', error);
      res.status(500).json({ message: 'Error updating department' });
    }
  },
);

app.delete(
  '/api/admin/departments/:id',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const id = Number(req.params['id']);
    try {
      await dbPool.query('DELETE FROM departments WHERE id = ?', [id]);
      res.json({ message: 'Department deleted successfully' });
    } catch (error) {
      console.error('Error deleting department', error);
      res.status(500).json({ message: 'Error deleting department' });
    }
  },
);

app.get(
  '/api/admin/categories',
  authMiddleware,
  requireAdmin,
  async (_req: AuthRequest, res: Response): Promise<void> => {
    try {
      const [rows] = await dbPool.query('SELECT * FROM categories ORDER BY name');
      res.json(rows);
    } catch (error) {
      console.error('Error fetching categories', error);
      res.status(500).json({ message: 'Error fetching categories' });
    }
  },
);

app.post(
  '/api/admin/categories',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const { name, description } = req.body as { name?: string; description?: string };
    if (!name) {
      res.status(400).json({ message: 'name is required' });
      return;
    }
    try {
      await dbPool.query('INSERT INTO categories (name, description) VALUES (?, ?)', [
        name,
        description || null,
      ]);
      res.status(201).json({ message: 'Category created successfully' });
    } catch (error) {
      console.error('Error creating category', error);
      res.status(500).json({ message: 'Error creating category' });
    }
  },
);

app.patch(
  '/api/admin/categories/:id',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const id = Number(req.params['id']);
    const { name, description } = req.body as { name?: string; description?: string };

    const fields: string[] = [];
    const params: any[] = [];
    if (name) {
      fields.push('name = ?');
      params.push(name);
    }
    if (typeof description !== 'undefined') {
      fields.push('description = ?');
      params.push(description);
    }
    if (!fields.length) {
      res.status(400).json({ message: 'Nothing to update' });
      return;
    }
    params.push(id);

    try {
      await dbPool.query(
        `UPDATE categories SET ${fields.join(', ')} WHERE id = ?`,
        params,
      );
      res.json({ message: 'Category updated successfully' });
    } catch (error) {
      console.error('Error updating category', error);
      res.status(500).json({ message: 'Error updating category' });
    }
  },
);

app.delete(
  '/api/admin/categories/:id',
  authMiddleware,
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const id = Number(req.params['id']);
    try {
      await dbPool.query('DELETE FROM categories WHERE id = ?', [id]);
      res.json({ message: 'Category deleted successfully' });
    } catch (error) {
      console.error('Error deleting category', error);
      res.status(500).json({ message: 'Error deleting category' });
    }
  },
);

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
