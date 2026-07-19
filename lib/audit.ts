import { headers } from "next/headers";
import { prisma } from "@/lib/db";

export type AuditAction =
  | "auth.register"
  | "auth.email_verified"
  | "auth.login_success"
  | "auth.login_failed"
  | "auth.logout"
  | "auth.2fa_enabled"
  | "auth.password_reset_requested"
  | "auth.password_reset_completed"
  | "admin.account_approved"
  | "admin.account_suspended"
  | "admin.account_reactivated"
  | "admin.account_deleted"
  | "admin.role_changed"
  | "folder.created"
  | "folder.renamed"
  | "folder.deleted"
  | "folder.access_granted"
  | "folder.access_revoked"
  | "file.uploaded"
  | "file.downloaded"
  | "content.deleted";

interface LogAuditParams {
  userId?: string | null;
  action: AuditAction;
  targetType: string;
  targetId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

/** Écrit une entrée dans le journal d'audit. Jamais modifié après écriture. */
export async function logAudit({
  userId,
  action,
  targetType,
  targetId,
  ip,
  userAgent,
}: LogAuditParams): Promise<void> {
  await prisma.auditLog.create({
    data: {
      userId: userId ?? null,
      action,
      targetType,
      targetId: targetId ?? null,
      ip: ip ?? null,
      userAgent: userAgent ?? null,
    },
  });
}

/** Extrait IP et user-agent d'une requête, en tenant compte du reverse proxy. */
export function getRequestMeta(request: Request): { ip: string; userAgent: string } {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  const userAgent = request.headers.get("user-agent") ?? "unknown";
  return { ip, userAgent };
}

/** Équivalent de getRequestMeta pour les Server Actions (pas de Request direct). */
export async function getActionMeta(): Promise<{ ip: string; userAgent: string }> {
  const headerList = await headers();
  const forwardedFor = headerList.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() || headerList.get("x-real-ip") || "unknown";
  const userAgent = headerList.get("user-agent") ?? "unknown";
  return { ip, userAgent };
}
