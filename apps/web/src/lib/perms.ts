export const ROLES = ["SUPER_ADMIN", "MANAGER", "SALES", "ACCOUNTS", "VIEWER"] as const;
export type Role = (typeof ROLES)[number] | "DEVELOPER";

const R = ["crm:read", "sales:read", "purchase:read", "stock:read", "dashboard:read"];
export const PERMISSIONS: Record<Role, string[]> = {
  DEVELOPER: ["platform:manage"],
  SUPER_ADMIN: [...R, "crm:write", "sales:write", "payments:write", "purchase:write", "stock:write", "users:read", "users:write", "company:write", "site:write", "audit:read"],
  MANAGER: [...R, "crm:write", "sales:write", "payments:write", "purchase:write", "stock:write", "site:write", "users:read", "audit:read"],
  SALES: ["crm:read", "crm:write", "sales:read", "sales:write", "stock:read", "dashboard:read"],
  ACCOUNTS: [...R, "payments:write", "sales:write", "purchase:write"],
  VIEWER: R,
};

export const EDITABLE_ROLES = ["MANAGER", "SALES", "ACCOUNTS", "VIEWER"] as const;
/** users:write and company:write stay with the super admin, so no role can raise its own access. */
export const GRANTABLE = ["crm:read", "crm:write", "sales:read", "sales:write", "payments:write", "purchase:read", "purchase:write", "stock:read", "stock:write", "site:write", "users:read", "audit:read"];
const NEEDS: Record<string, string> = { "crm:write": "crm:read", "sales:write": "sales:read", "payments:write": "sales:read", "purchase:write": "purchase:read", "stock:write": "stock:read" };

export const normalize = (list: string[]) => [...new Set(["dashboard:read", ...list, ...list.flatMap((p) => NEEDS[p] ?? [])])];
export const permissionsFor = (role: Role, overrides?: Record<string, string[]>) => overrides?.[role] ?? PERMISSIONS[role];
