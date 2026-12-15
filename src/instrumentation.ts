// Modo local: com ALERTS_LOOP=1 no .env.local, o próprio servidor do Trade
// checa os alertas a cada minuto (só funciona com o computador ligado e o app rodando).
// Na Vercel, deixe ALERTS_LOOP desligado e use o agendador externo em /api/cron/alerts.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.ALERTS_LOOP !== "1") return;
  const g = globalThis as unknown as { __tradeAlertsLoop?: boolean };
  if (g.__tradeAlertsLoop) return;
  g.__tradeAlertsLoop = true;

  const { checkAlerts } = await import("./lib/server/alerts/engine");
  const run = async () => {
    try {
      const r = await checkAlerts();
      if (r.fired || r.errors.length) console.log("[alertas]", JSON.stringify(r));
    } catch (err) {
      console.error("[alertas] falha na checagem", err);
    }
  };
  // Roda alguns segundos depois de cada virada de minuto (quando os candles fecham).
  const delay = 60_000 - (Date.now() % 60_000) + 5_000;
  setTimeout(() => {
    run();
    setInterval(run, 60_000);
  }, delay);
  console.log("[alertas] checagem local ligada (a cada minuto)");
}
