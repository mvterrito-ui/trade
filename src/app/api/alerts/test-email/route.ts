import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { alertEmailHtml, sendEmail } from "@/lib/server/email";

// Manda um e-mail de teste para o próprio usuário (confere se a configuração funciona).
export async function POST() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const lines = [`Olá, ${user.name}! Se você recebeu isto, os alertas do Trade vão chegar neste e-mail.`];
  const status = await sendEmail(user.email, "Trade: e-mail de teste", lines.join("\n"), alertEmailHtml("E-mail de teste", lines));
  return NextResponse.json({ status, to: user.email });
}
