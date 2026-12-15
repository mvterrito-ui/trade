import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { normalizeSettings } from "@/lib/settings";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const [row] = await sql<{ data: unknown }[]>`select data from user_settings where user_id = ${user.id}`;
  return NextResponse.json(normalizeSettings(row?.data));
}

export async function PUT(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const settings = normalizeSettings(await req.json().catch(() => null));
  await sql`
    insert into user_settings (user_id, data, updated_at)
    values (${user.id}, ${sql.json(settings)}, now())
    on conflict (user_id) do update set data = excluded.data, updated_at = now()
  `;
  return NextResponse.json(settings);
}
