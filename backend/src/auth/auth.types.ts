import type { AppRole } from '../common/constants/roles';

export interface LoginDto {
  email?: string;
  password?: string;
}

export interface RefreshTokenDto {
  refreshToken?: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  password: string;
  role: AppRole;
  department: string;
  status: 'active' | 'away';
  roleGroupId?: string | null;
  permissions?: string[];
  phone?: string | null;
  teacherProfile?: any;
  studentProfile?: any;
}

export interface AuthTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: AppRole;
  /** Session (device) id; absent on tokens issued before device tracking. */
  sid?: string;
  type: 'access' | 'refresh';
  exp: number;
  iat: number;
}

export interface AuthSession {
  sessionId?: string;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    name: string;
    email: string;
    role: AppRole;
    department: string;
    status: 'active' | 'away';
    phone?: string | null;
    teacherProfile?: any;
    studentProfile?: any;
  };
}
