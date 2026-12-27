import { AuthSessionResult, AuthUser, NavigationTab, UserRole } from '../types';
import { apiRequest, clearStoredAuthToken, setStoredAuthToken } from './apiClient';

interface BackendUserResponse {
  id: string;
  username: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  assigned_counter_id: string | null;
  is_active: boolean;
  permissions: string[];
  last_login_at: string | null;
  created_at: string;
}

interface BackendAuthTokenResponse {
  access_token: string;
  token_type: 'bearer';
  expires_at: string;
  user: BackendUserResponse;
}

export interface BootstrapStatusData {
  needsBootstrap: boolean;
  totalUsers: number;
}

export const ROLE_DISPLAY_META: Record<
  UserRole,
  { label: string; shortLabel: string; description: string; tone: 'navy' | 'sky' | 'emerald' }
> = {
  super_admin: {
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    description: 'Full system access, user roles, ML retraining, venue & IoT controls',
    tone: 'navy',
  },
  queue_manager: {
    label: 'Queue Manager',
    shortLabel: 'Manager',
    description: 'Manage visitors, queues, counters, optimization & analytics',
    tone: 'sky',
  },
  counter_operator: {
    label: 'Counter Operator',
    shortLabel: 'Operator',
    description: 'Call tokens and update assigned counter console status',
    tone: 'emerald',
  },
};

const ROLE_TABS: Record<UserRole, NavigationTab[]> = {
  super_admin: [
    'dashboard',
    'live-queue',
    'token-generation',
    'track-token',
    'counters',
    'visitors',
    'analytics',
    'iot',
    'ai-copilot',
    'display-board',
    'settings',
    'users',
  ],
  queue_manager: [
    'dashboard',
    'live-queue',
    'token-generation',
    'track-token',
    'counters',
    'visitors',
    'analytics',
    'iot',
    'ai-copilot',
    'display-board',
  ],
  counter_operator: ['counters', 'live-queue', 'track-token', 'display-board'],
};

export function canRoleAccessTab(role: UserRole | null | undefined, tab: NavigationTab): boolean {
  if (!role) return tab === 'display-board' || tab === 'track-token';
  return ROLE_TABS[role].includes(tab);
}

export function defaultTabForRole(role: UserRole): NavigationTab {
  return role === 'counter_operator' ? 'counters' : 'dashboard';
}

function mapUser(raw: BackendUserResponse): AuthUser {
  return {
    id: raw.id,
    username: raw.username,
    fullName: raw.full_name,
    email: raw.email,
    role: raw.role,
    assignedCounterId: raw.assigned_counter_id,
    isActive: raw.is_active,
    permissions: raw.permissions,
    lastLoginAt: raw.last_login_at,
    createdAt: raw.created_at,
  };
}

function mapSession(raw: BackendAuthTokenResponse): AuthSessionResult {
  setStoredAuthToken(raw.access_token);
  return {
    accessToken: raw.access_token,
    expiresAt: raw.expires_at,
    user: mapUser(raw.user),
  };
}

export const authService = {
  getBootstrapStatus: async (): Promise<BootstrapStatusData> => {
    const raw = await apiRequest<{ needs_bootstrap: boolean; total_users: number }>(
      '/auth/bootstrap-status'
    );
    return {
      needsBootstrap: raw.needs_bootstrap,
      totalUsers: raw.total_users,
    };
  },

  bootstrapSuperAdmin: async (payload: {
    username: string;
    fullName: string;
    email?: string;
    password: string;
  }): Promise<AuthSessionResult> => {
    const raw = await apiRequest<BackendAuthTokenResponse>('/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify({
        username: payload.username,
        full_name: payload.fullName,
        email: payload.email || null,
        password: payload.password,
      }),
    });
    return mapSession(raw);
  },

  login: async (username: string, password: string): Promise<AuthSessionResult> => {
    const raw = await apiRequest<BackendAuthTokenResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    return mapSession(raw);
  },

  logout: async (): Promise<void> => {
    try {
      await apiRequest<{ logged_out: boolean; message: string }>('/auth/logout', {
        method: 'POST',
      });
    } finally {
      clearStoredAuthToken();
    }
  },

  getMe: async (): Promise<AuthUser> => {
    const raw = await apiRequest<BackendUserResponse>('/auth/me');
    return mapUser(raw);
  },

  listUsers: async (): Promise<AuthUser[]> => {
    const raw = await apiRequest<BackendUserResponse[]>('/auth/users');
    return raw.map(mapUser);
  },

  createUser: async (payload: {
    username: string;
    fullName: string;
    email?: string;
    role: UserRole;
    assignedCounterId?: string | null;
    password: string;
  }): Promise<AuthUser> => {
    const raw = await apiRequest<BackendUserResponse>('/auth/users', {
      method: 'POST',
      body: JSON.stringify({
        username: payload.username,
        full_name: payload.fullName,
        email: payload.email || null,
        role: payload.role,
        assigned_counter_id: payload.assignedCounterId || null,
        password: payload.password,
      }),
    });
    return mapUser(raw);
  },

  updateUser: async (
    userId: string,
    patch: {
      fullName?: string;
      email?: string | null;
      role?: UserRole;
      assignedCounterId?: string | null;
      isActive?: boolean;
      newPassword?: string;
    }
  ): Promise<AuthUser> => {
    const raw = await apiRequest<BackendUserResponse>(
      `/auth/users/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: patch.fullName,
          email: patch.email,
          role: patch.role,
          assigned_counter_id: patch.assignedCounterId,
          is_active: patch.isActive,
          new_password: patch.newPassword,
        }),
      }
    );
    return mapUser(raw);
  },

  deleteUser: async (userId: string): Promise<void> => {
    await apiRequest<void>(`/auth/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  },
};
