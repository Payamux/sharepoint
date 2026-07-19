import type { AccountStatus, Role } from "@/lib/generated/prisma/enums";

interface SecureShareSessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: AccountStatus;
  emailVerified: Date | null;
  image?: string | null;
}

// @auth/core/jwt et @auth/core/types sont les modules d'origine des
// interfaces JWT/Session — "next-auth" et "next-auth/jwt" ne font que les
// ré-exporter, ce qui ne suffit pas pour la fusion de déclarations.
declare module "@auth/core/types" {
  interface Session {
    user: SecureShareSessionUser;
  }
}

declare module "next-auth" {
  interface Session {
    user: SecureShareSessionUser;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    /** Identifiant de la ligne Session en base (source de vérité pour la révocation). */
    sid?: string;
    uid?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    sid?: string;
    uid?: string;
  }
}
