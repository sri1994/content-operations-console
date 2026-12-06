export const USER_ROLES = ['EDITOR', 'SENIOR_EDITOR', 'ADMIN'] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const USER_ROLE_LABELS: Readonly<Record<UserRole, string>> = {
  EDITOR: 'Editor',
  SENIOR_EDITOR: 'Senior Editor',
  ADMIN: 'Admin',
};
