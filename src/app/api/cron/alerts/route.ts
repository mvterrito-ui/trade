import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { checkAlerts } from "@/lib/server/alerts/engine";

// Checagem dos alertas, chamada a cada minuto por um agendador externo
// (cron-job.org ou Vercel Cron) com o cabeçalho:  Authorization: Bearer <CRON_SECRET>
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok = !!secret && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  return NextResponse.json(await checkAlerts());
}
