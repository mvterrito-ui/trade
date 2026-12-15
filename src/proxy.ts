import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifyToken } from "@/lib/server/token";

// Tudo exige login, exceto a tela de login e a rota que faz o login.
export function proxy(req: NextRequest) {
  const loggedIn = verifyToken(req.cookies.get(SESSION_COOKIE)?.value) !== null;
  const { pathname } = req.nextUrl;

  if (pathname === "/login") {
    return loggedIn ? NextResponse.redirect(new URL("/", req.url)) : NextResponse.next();
  }
  if (loggedIn) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  // /api/cron se protege sozinho com CRON_SECRET (o agendador não tem login)
  matcher: ["/((?!api/auth/login|api/cron|_next/static|_next/image|favicon.ico).*)"],
};
