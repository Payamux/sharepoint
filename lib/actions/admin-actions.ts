"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { getActionMeta, logAudit } from "@/lib/audit";
import { generateSecureToken, hashPassword } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { sendAccountApprovedEmail } from "@/lib/email";
import {
  approveAccountSchema,
  changeRoleSchema,
  deleteAccountSchema,
  reactivateAccountSchema,
  suspendAccountSchema,
} from "@/lib/validations/auth";

type ActionResult = { success: true } | { success: false; error: string };

async function requireAdmin() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    throw new Error("Accès refusé.");
  }
  return session.user;
}

export async function approveAccountAction(input: { userId: string }): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = approveAccountSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };

  const user = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!user || user.status !== "PENDING") {
    return { success: false, error: "Ce compte n'est pas en attente d'approbation." };
  }

  await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });

  const meta = await getActionMeta();
  await logAudit({
    userId: admin.id,
    action: "admin.account_approved",
    targetType: "User",
    targetId: user.id,
    ...meta,
  });

  await sendAccountApprovedEmail(user.email, `${process.env.APP_URL}/login`);

  revalidatePath("/admin/accounts");
  return { success: true };
}

export async function suspendAccountAction(input: { userId: string }): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = suspendAccountSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };

  if (parsed.data.userId === admin.id) {
    return { success: false, error: "Vous ne pouvez pas suspendre votre propre compte." };
  }

  const user = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!user || user.status === "SUSPENDED") {
    return { success: false, error: "Compte introuvable ou déjà suspendu." };
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { status: "SUSPENDED" } }),
    // Révocation immédiate de toutes les sessions actives (exigence section 4.5).
    prisma.session.deleteMany({ where: { userId: user.id } }),
  ]);

  const meta = await getActionMeta();
  await logAudit({
    userId: admin.id,
    action: "admin.account_suspended",
    targetType: "User",
    targetId: user.id,
    ...meta,
  });

  revalidatePath("/admin/accounts");
  return { success: true };
}

export async function reactivateAccountAction(input: { userId: string }): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = reactivateAccountSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };

  const user = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!user || user.status !== "SUSPENDED") {
    return { success: false, error: "Ce compte n'est pas suspendu." };
  }

  await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });

  const meta = await getActionMeta();
  await logAudit({
    userId: admin.id,
    action: "admin.account_reactivated",
    targetType: "User",
    targetId: user.id,
    ...meta,
  });

  revalidatePath("/admin/accounts");
  return { success: true };
}

/**
 * Suppression = anonymisation irréversible (email/nom/identifiants
 * effacés) plutôt qu'un DELETE SQL : le contenu déjà créé par
 * l'utilisateur (dossiers, fichiers, notes, commentaires) doit rester
 * intact et attribuable — voir le commentaire sur AccountStatus.DELETED
 * dans le schéma.
 */
export async function deleteAccountAction(input: { userId: string }): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = deleteAccountSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };

  if (parsed.data.userId === admin.id) {
    return { success: false, error: "Vous ne pouvez pas supprimer votre propre compte." };
  }

  const user = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!user || user.status === "DELETED") {
    return { success: false, error: "Compte introuvable." };
  }

  if (user.role === "ADMIN") {
    const otherActiveAdmins = await prisma.user.count({
      where: { role: "ADMIN", status: "ACTIVE", id: { not: user.id } },
    });
    if (otherActiveAdmins === 0) {
      return { success: false, error: "Impossible de supprimer le dernier administrateur actif." };
    }
  }

  const anonymizedEmail = `deleted-${generateSecureToken(8)}@deleted.invalid`;
  const unusablePasswordHash = await hashPassword(generateSecureToken());

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        status: "DELETED",
        email: anonymizedEmail,
        name: "Compte supprimé",
        passwordHash: unusablePasswordHash,
        totpSecret: null,
        totpEnabledAt: null,
        image: null,
      },
    }),
    prisma.session.deleteMany({ where: { userId: user.id } }),
    prisma.recoveryCode.deleteMany({ where: { userId: user.id } }),
  ]);

  const meta = await getActionMeta();
  await logAudit({
    userId: admin.id,
    action: "admin.account_deleted",
    targetType: "User",
    targetId: user.id,
    ...meta,
  });

  revalidatePath("/admin/accounts");
  return { success: true };
}

export async function changeRoleAction(input: {
  userId: string;
  role: "ADMIN" | "MEMBER";
}): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = changeRoleSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Requête invalide." };
  const { userId, role } = parsed.data;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status === "DELETED") {
    return { success: false, error: "Compte introuvable." };
  }
  if (user.role === role) return { success: true };

  if (user.role === "ADMIN" && role === "MEMBER") {
    const otherActiveAdmins = await prisma.user.count({
      where: { role: "ADMIN", status: "ACTIVE", id: { not: userId } },
    });
    if (otherActiveAdmins === 0) {
      return { success: false, error: "Impossible de retirer le dernier administrateur actif." };
    }
  }

  await prisma.user.update({ where: { id: userId }, data: { role } });

  const meta = await getActionMeta();
  await logAudit({
    userId: admin.id,
    action: "admin.role_changed",
    targetType: "User",
    targetId: userId,
    ...meta,
  });

  revalidatePath("/admin/accounts");
  return { success: true };
}
