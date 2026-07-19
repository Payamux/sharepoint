import { z } from "zod";

// Cohérent avec PROJET.md section 6 : 12 caractères minimum. La vérification
// contre les mots de passe compromis (HIBP) se fait séparément
// (lib/password-policy.ts) car elle nécessite un appel réseau.
export const passwordSchema = z
  .string()
  .min(12, "Le mot de passe doit contenir au moins 12 caractères.")
  .max(256, "Le mot de passe est trop long.");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Adresse email invalide.")
  .max(320);

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1, "Le nom est requis.").max(100),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const verifyEmailSchema = z.object({
  token: z.string().min(1),
});

export const loginPrecheckSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Mot de passe requis.").max(256),
});
export type LoginPrecheckInput = z.infer<typeof loginPrecheckSchema>;

const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Le code doit contenir 6 chiffres.");

export const totpVerifySchema = z.object({
  ticket: z.string().min(1),
  code: totpCodeSchema,
});

export const recoveryCodeVerifySchema = z.object({
  ticket: z.string().min(1),
  recoveryCode: z
    .string()
    .trim()
    .min(1, "Code de récupération requis.")
    .max(64),
});

export const totpSetupConfirmSchema = z.object({
  ticket: z.string().min(1),
  code: totpCodeSchema,
});

export const requestPasswordResetSchema = z.object({
  email: emailSchema,
});
export type RequestPasswordResetInput = z.infer<
  typeof requestPasswordResetSchema
>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const approveAccountSchema = z.object({
  userId: z.string().min(1),
});

export const suspendAccountSchema = z.object({
  userId: z.string().min(1),
});

export const reactivateAccountSchema = z.object({
  userId: z.string().min(1),
});

export const deleteAccountSchema = z.object({
  userId: z.string().min(1),
});

export const changeRoleSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["ADMIN", "MEMBER"]),
});
