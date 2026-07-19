import nodemailer from "nodemailer";

let transporter: nodemailer.Transporter | null | undefined;

function getTransporter(): nodemailer.Transporter | null {
  if (transporter !== undefined) return transporter;

  if (!process.env.SMTP_HOST) {
    transporter = null;
    return transporter;
  }

  const port = Number(process.env.SMTP_PORT ?? 587);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      : undefined,
  });
  return transporter;
}

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Envoie un email via SMTP. Si SMTP n'est pas configuré (dev local), le
 * contenu est simplement loggé — évite de bloquer le développement sans
 * exposer accidentellement un vrai envoi.
 */
export async function sendEmail({ to, subject, html, text }: SendEmailParams): Promise<void> {
  const client = getTransporter();

  if (!client) {
    console.warn(
      `[email] SMTP non configuré — email non envoyé.\nÀ: ${to}\nSujet: ${subject}\n${text}`,
    );
    return;
  }

  await client.sendMail({
    from: process.env.SMTP_FROM ?? "SecureShare <no-reply@localhost>",
    to,
    subject,
    html,
    text,
  });
}

function layout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px;">
      <tr><td>
        <h1 style="font-size:18px;margin:0 0 16px;">${title}</h1>
        ${bodyHtml}
        <p style="font-size:12px;color:#71717a;margin-top:32px;">SecureShare — plateforme interne de partage sécurisé de documents.</p>
      </td></tr>
    </table>
  </body>
</html>`;
}

function button(url: string, label: string): string {
  return `<p style="margin:24px 0;"><a href="${url}" style="background:#2f5fac;color:#ffffff;padding:10px 20px;border-radius:6px;text-decoration:none;font-size:14px;display:inline-block;">${label}</a></p>
<p style="font-size:12px;color:#71717a;word-break:break-all;">${url}</p>`;
}

export async function sendVerificationEmail(to: string, verifyUrl: string): Promise<void> {
  await sendEmail({
    to,
    subject: "Vérifiez votre adresse email",
    html: layout(
      "Vérifiez votre adresse email",
      `<p style="font-size:14px;line-height:1.5;">Confirmez votre adresse email pour finaliser votre inscription. Ce lien expire dans 24 heures.</p>${button(verifyUrl, "Vérifier mon email")}`,
    ),
    text: `Vérifiez votre adresse email : ${verifyUrl} (expire dans 24 heures)`,
  });
}

export async function sendAccountApprovedEmail(to: string, loginUrl: string): Promise<void> {
  await sendEmail({
    to,
    subject: "Votre compte a été approuvé",
    html: layout(
      "Votre compte a été approuvé",
      `<p style="font-size:14px;line-height:1.5;">Un administrateur a approuvé votre compte SecureShare. Vous pouvez maintenant vous connecter et configurer l'authentification à deux facteurs.</p>${button(loginUrl, "Se connecter")}`,
    ),
    text: `Votre compte a été approuvé. Connectez-vous : ${loginUrl}`,
  });
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  await sendEmail({
    to,
    subject: "Réinitialisation de votre mot de passe",
    html: layout(
      "Réinitialisation de votre mot de passe",
      `<p style="font-size:14px;line-height:1.5;">Une demande de réinitialisation de mot de passe a été effectuée pour ce compte. Ce lien expire dans 1 heure. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.</p>${button(resetUrl, "Réinitialiser mon mot de passe")}`,
    ),
    text: `Réinitialisez votre mot de passe : ${resetUrl} (expire dans 1 heure)`,
  });
}

export async function sendPendingAccountNotification(
  adminEmails: string[],
  pendingUserEmail: string,
  adminUrl: string,
): Promise<void> {
  if (adminEmails.length === 0) return;
  await Promise.all(
    adminEmails.map((to) =>
      sendEmail({
        to,
        subject: "Nouveau compte en attente d'approbation",
        html: layout(
          "Nouveau compte en attente",
          `<p style="font-size:14px;line-height:1.5;">Le compte <strong>${pendingUserEmail}</strong> attend votre approbation.</p>${button(adminUrl, "Voir les comptes en attente")}`,
        ),
        text: `Le compte ${pendingUserEmail} attend votre approbation : ${adminUrl}`,
      }),
    ),
  );
}
