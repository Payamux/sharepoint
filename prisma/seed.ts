/**
 * Crée (ou met à jour) le premier compte administrateur, nécessaire pour
 * amorcer le système : sans lui, aucun compte PENDING ne peut jamais être
 * approuvé. La 2FA reste à configurer à la première connexion, comme pour
 * tout autre compte.
 *
 * Usage : SEED_ADMIN_EMAIL=... SEED_ADMIN_PASSWORD=... SEED_ADMIN_NAME=... npx prisma db seed
 */
import { hashPassword } from "../lib/crypto";
import { prisma } from "../lib/db";

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME ?? "Administrateur";

  if (!email || !password) {
    console.error(
      "SEED_ADMIN_EMAIL et SEED_ADMIN_PASSWORD sont requis pour créer le compte admin initial.",
    );
    process.exit(1);
  }
  if (password.length < 12) {
    console.error("SEED_ADMIN_PASSWORD doit contenir au moins 12 caractères.");
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name,
      passwordHash,
      role: "ADMIN",
      status: "ACTIVE",
      emailVerified: new Date(),
    },
  });

  console.log(`Compte admin prêt : ${user.email} (statut : ${user.status}).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
