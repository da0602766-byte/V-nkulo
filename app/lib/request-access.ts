import type { TenantContext } from "./tenant";

export const LEGACY_REQUEST_MANAGERS = ["pastoral.panel.view", "community.settings.manage", "platform.admin.view", "community.admin.view", "requests.manage"];

type RequestAccess = Pick<TenantContext, "permissions" | "isOwner" | "isCommunityOwner" | "papel" | "hierarchy">;

/** Quem atende pedidos. Com hierarquia, ler assunto pastoral não basta. */
export function canManageRequests(context: RequestAccess) {
  if (!context.hierarchy) return context.permissions.some((permission) => LEGACY_REQUEST_MANAGERS.includes(permission));
  return context.isOwner || context.isCommunityOwner || context.papel === "ADMIN_COMUNIDADE" ||
    context.permissions.includes("requests.manage");
}

/** Quem lê aconselhamento e pedidos marcados como pastorais. */
export function canReadPastoral(context: RequestAccess) {
  return !context.hierarchy || context.hierarchy.access.includes("pas");
}
