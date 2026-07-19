"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/lib/auth";

interface CompleteLoginParams {
  ticket: string;
  code?: string;
  recoveryCode?: string;
}

type CompleteLoginResult = { success: true } | { success: false; error: string };

export async function completeLoginAction(
  params: CompleteLoginParams,
): Promise<CompleteLoginResult> {
  try {
    await signIn("credentials", {
      ticket: params.ticket,
      code: params.code,
      recoveryCode: params.recoveryCode,
      flow: params.recoveryCode ? "recovery" : "code",
      redirect: false,
    });
    return { success: true };
  } catch (error) {
    if (error instanceof AuthError) {
      return { success: false, error: "Code invalide, expiré, ou trop de tentatives." };
    }
    throw error;
  }
}

export async function logoutAction(): Promise<void> {
  await signOut({ redirect: false });
}
