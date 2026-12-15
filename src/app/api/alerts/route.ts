import { NextResponse, type NextRequest } from "next/server";
import { parseAlertInput, type Alert, type AlertEvent } from "@/lib/alerts";
import { currentUser } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { emailConfigured } from "@/lib/server/email";
import { lastClosedBarStart } from "@/lib/server/alerts/engine";

const MAX_ALERTS = 50;

type Row = {
  id: string; symbol: Alert["symbol"]; interval: Alert["interval"]; condition: Alert["condition"];
  frequency: Alert["frequency"]; active: boolean; created_at: Date; last_triggered_at: Date | null;
};

// Lista os alertas do usuário e os disparos recentes.
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const rows = await sql<Row[]>`
    select id, symbol, interval, condition, frequency, active, created_at, last_triggered_at
    from alerts where user_id = ${user.id} order by created_at desc
  `;
  const events = await sql<{ id: string; alert_id: string | null; fired_at: Date; message: string; email_status: string }[]>`
    select id, alert_id, fired_at, message, email_status from alert_events
    where user_id = ${user.id} order by fired_at desc limit 20
  `;
  const alerts: Alert[] = rows.map((r) => ({
    id: r.id, symbol: r.symbol, interval: r.interval, condition: r.condition, frequency: r.frequency,
    active: r.active, createdAt: r.created_at.toISOString(), lastTriggeredAt: r.last_triggered_at?.toISOString() ?? null,
  }));
  const ev: AlertEvent[] = events.map((e) => ({
    id: Number(e.id), alertId: e.alert_id, firedAt: e.fired_at.toISOString(), message: e.message, emailStatus: e.email_status,
  }));
  return NextResponse.json({ alerts, events: ev, email: emailConfigured() !== null, to: user.email });
}

// Cria um alerta. Só passa a valer a partir do próximo candle que fechar.
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const input = parseAlertInput(await req.json().catch(() => null));
  if (typeof input === "string") return NextResponse.json({ error: input }, { status: 400 });
  const [{ count }] = await sql<{ count: string }[]>`select count(*) from alerts where user_id = ${user.id}`;
  if (Number(count) >= MAX_ALERTS) return NextResponse.json({ error: `limite de ${MAX_ALERTS} alertas` }, { status: 400 });

  const [row] = await sql<{ id: string }[]>`
    insert into alerts (user_id, symbol, interval, condition, frequency, last_bar_time)
    values (${user.id}, ${input.symbol}, ${input.interval}, ${sql.json(input.condition)}, ${input.frequency},
            ${lastClosedBarStart(input.symbol, input.interval)})
    returning id
  `;
  return NextResponse.json({ id: row.id }, { status: 201 });
}
