export const ROLES = ["SUPER_ADMIN", "MANAGER", "SALES", "ACCOUNTS", "VIEWER"] as const;
export type Role = (typeof ROLES)[number] | "DEVELOPER";

const R = ["crm:read", "sales:read", "purchase:read", "stock:read", "dashboard:read"];
export const PERMISSIONS: Record<Role, string[]> = {
  DEVELOPER: ["platform:manage"],
  SUPER_ADMIN: [...R, "crm:write", "sales:write", "payments:write", "purchase:write", "stock:write", "users:read", "users:write", "company:write", "audit:read"],
  MANAGER: [...R, "crm:write", "sales:write", "payments:write", "purchase:write", "stock:write", "users:read", "audit:read"],
  SALES: ["crm:read", "crm:write", "sales:read", "sales:write", "stock:read", "dashboard:read"],
  ACCOUNTS: [...R, "payments:write", "sales:write", "purchase:write"],
  VIEWER: R,
};
