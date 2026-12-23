export type UserStatus = "ACTIVE" | "INACTIVE";
export type PlatformRole = "USER" | "SUPER_ADMIN";

export interface UserProfile {
  id: string;
  login: string;
  displayName: string;
  phone?: string;
  bio?: string;
  status: UserStatus;
  /**
   * Note: Backend `userView` currently omits `platformRole` on `/auth/login` and `/me`.
   * Kept optional here for forward compatibility; Admin clients verify `SUPER_ADMIN`
   * against `/admin/*` when absent.
   */
  platformRole?: PlatformRole;
}

export interface AdminUser extends UserProfile {
  platformRole: PlatformRole;
  lastLoginAt?: string | null;
  lastSeenAt?: string | null;
}

export interface GymTheme {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
}

export interface OpeningHour {
  day: number; // 0..6
  opens: string; // HH:MM
  closes: string; // HH:MM
}

export interface Gym {
  id: string;
  name: string;
  slug: string;
  description?: string;
  location?: string;
  timezone?: string;
  currency?: string;
  openingHours?: OpeningHour[];
  theme?: GymTheme;
}

export interface AdminGym extends Gym {
  active?: boolean;
  published?: boolean;
}

export interface AuditEvent {
  _id: string;
  gymId?: string | null;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ValidationIssue {
  path: Array<string | number>;
  message: string;
}

export interface ApiErrorPayload {
  error: string;
  issues?: ValidationIssue[];
}

export interface LoginRequest {
  login: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  user: UserProfile;
}

export interface RefreshResponse {
  accessToken: string;
}

export interface CreateUserRequest {
  login: string;
  displayName: string;
  password: string;
  platformRole?: PlatformRole;
  phone?: string;
  bio?: string;
}

export interface UpdateUserRequest {
  displayName?: string;
  phone?: string;
  bio?: string;
  status?: UserStatus;
  platformRole?: PlatformRole;
}

export interface ProvisionGymRequest {
  name: string;
  slug: string;
  ownerUserId: string;
  description?: string;
  location?: string;
  timezone?: string;
  currency?: string;
  openingHours?: OpeningHour[];
  published?: boolean;
  reminderLeadDays?: number;
  theme?: GymTheme;
}

export interface UpdateGymRequest {
  name?: string;
  slug?: string;
  description?: string;
  location?: string;
  timezone?: string;
  openingHours?: OpeningHour[];
  published?: boolean;
  active?: boolean;
  reminderLeadDays?: number;
  theme?: GymTheme;
}

export interface AssignOwnerRequest {
  userId: string;
  active?: boolean;
}
