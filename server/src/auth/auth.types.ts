import type { SystemRole } from '../generated/prisma/client';
import type { PermissionMatrix } from '../common/types/auth-user';

export type MeResponse = {
  user: {
    id: string;
    email: string;
    name: string;
    teamId: string | null;
    reportingManagerId: string | null;
    /** Plan 28d: the profile picture's id, null for initials. */
    avatar: { id: string } | null;
  };
  company: { id: string; name: string; timezone: string };
  role: {
    id: string;
    code: string;
    name: string;
    systemRole: SystemRole | null;
  };
  isSuperAdmin: boolean;
  permissions: PermissionMatrix;
};

export type RefreshResponse = {
  accessToken: string;
  accessTokenExpiresAt: string;
};

export type LoginResponse = RefreshResponse & { me: MeResponse };

/** Service result; the raw refresh token only ever goes into the cookie. */
export type IssuedTokens = RefreshResponse & { refreshToken: string };
export type LoginResult = IssuedTokens & { me: MeResponse };

export const INVALID_RESET_LINK = 'This reset link is invalid or has expired.';

export type ForgotPasswordRequest = { email: string };
export type ResetPasswordRequest = { token: string; newPassword: string };
