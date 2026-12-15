import "server-only";
import nodemailer from "nodemailer";

// Envio de e-mail. Configure UMA das opções no .env.local (ou na Vercel):
//
//  A) Gmail (mais simples para 2 pessoas, sem domínio próprio):
//     SMTP_URL=smtps://seuemail%40gmail.com:SENHA_DE_APP@smtp.gmail.com:465
//     EMAIL_FROM="Trade <seuemail@gmail.com>"
//     (a "senha de app" é gerada em myaccount.google.com/apppasswords; não é a senha normal)
//
//  B) Resend (resend.com):
//     RESEND_API_KEY=re_...
//     EMAIL_FROM="Trade <alertas@seudominio.com>"
//     (sem domínio verificado, o Resend só entrega para o e-mail dono da conta)
//
// Sem nenhuma configurada, o e-mail não sai: o alerta aparece só na tela (status "sem e-mail").

export type EmailStatus = "enviado" | "sem e-mail" | `falhou: ${string}`;

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

export function emailConfigured(): "smtp" | "resend" | null {
  if (process.env.SMTP_URL) return "smtp";
  if (process.env.RESEND_API_KEY) return "resend";
  return null;
}

export async function sendEmail(to: string, subject: string, text: string, html: string): Promise<EmailStatus> {
  const from = process.env.EMAIL_FROM ?? "Trade <alertas@trade.local>";
  try {
    switch (emailConfigured()) {
      case "smtp": {
        transport ??= nodemailer.createTransport(process.env.SMTP_URL);
        await transport.sendMail({ from, to, subject, text, html });
        return "enviado";
      }
      case "resend": {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to, subject, text, html }),
        });
        if (!res.ok) return `falhou: Resend ${res.status}`;
        return "enviado";
      }
      default:
        console.log(`[alerta sem e-mail configurado] para ${to}: ${subject}`);
        return "sem e-mail";
    }
  } catch (err) {
    console.error("Falha ao enviar e-mail", err);
    return `falhou: ${err instanceof Error ? err.message.slice(0, 80) : "erro"}`;
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** E-mail simples, no visual escuro do Trade. */
export function alertEmailHtml(title: string, lines: string[]): string {
  return `<!doctype html><html><body style="margin:0;background:#0F1218;font-family:Arial,sans-serif;color:#D1D4DC">
<div style="max-width:520px;margin:0 auto;padding:24px">
<p style="margin:0 0 16px;font-size:16px;font-weight:bold;color:#F2F3F5">Trade · alerta</p>
<div style="background:#131720;border:1px solid #232833;border-radius:8px;padding:20px">
<p style="margin:0 0 12px;font-size:18px;color:#F5C542">${esc(title)}</p>
${lines.map((l) => `<p style="margin:4px 0;font-size:14px">${esc(l)}</p>`).join("")}
</div></div></body></html>`;
}
