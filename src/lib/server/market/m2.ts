import "server-only";
import { cached } from "./cache";

// "Global M2" sem China: EUA + zona do euro + Japão + Reino Unido, tudo em dólares.
// Fontes oficiais e grátis, mensais (sem chave):
//   EUA: Federal Reserve, H.6, M2 com ajuste sazonal (bilhões de US$)
//   Zona do euro: BCE, M2 (milhões de €)
//   Japão: Banco do Japão, M2 (100 milhões de ¥)
//   Reino Unido: Bank of England, M4 (milhões de £)
//   Câmbio (média do mês): BCE, cotações do euro em US$, ¥ e £ (cruzadas para dólar)
// Fonte dos dados do Japão: Bank of Japan (exigência dos termos de uso da API do BoJ).

const UA = { "User-Agent": "Trade/1.0 (uso pessoal)" };
const START_YEAR = 2010;

export type M2Point = { time: number; total: number; us: number; eu: number; jp: number; uk: number };

/** Chave do mês: "2026-10" */
type Series = Map<string, number>;
const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA, cache: "no-store" });
  if (!res.ok) throw new Error(`${new URL(url).hostname} ${res.status}`);
  return res.text();
}

/** Federal Reserve H.6: pacote mensal (CSV com cabeçalho de 6 linhas); coluna "M2.M" = M2 com ajuste sazonal. */
async function fedM2(): Promise<Series> {
  const csv = await get(
    "https://www.federalreserve.gov/datadownload/Output.aspx?rel=H6&series=798e2796917702a5f8423426ba7e6b42&lastobs=&from=&to=&filetype=csv&label=include&layout=seriescolumn&type=package",
  );
  const lines = csv.trim().split("\n");
  const hi = lines.findIndex((l) => l.startsWith('"Time Period"'));
  const col = lines[hi]?.split(",").map((c) => c.replace(/"/g, "")).indexOf("M2.M") ?? -1;
  if (hi < 0 || col < 0) throw new Error("Federal Reserve: formato do M2 mudou");
  const out: Series = new Map();
  for (const l of lines.slice(hi + 1)) {
    const c = l.split(",");
    const v = +c[col];
    if (c[0] >= String(START_YEAR) && c[col] && Number.isFinite(v)) out.set(c[0], v);
  }
  return out;
}

/** BCE (SDMX, CSV): coluna TIME_PERIOD (AAAA-MM) e OBS_VALUE. */
async function ecb(key: string): Promise<Series> {
  const csv = await get(`https://data-api.ecb.europa.eu/service/data/${key}?startPeriod=${START_YEAR}-01&format=csvdata`);
  const [head, ...rows] = csv.trim().split("\n");
  const cols = head.split(",");
  const ti = cols.indexOf("TIME_PERIOD");
  const vi = cols.indexOf("OBS_VALUE");
  const out: Series = new Map();
  for (const r of rows) {
    const c = r.split(",");
    if (c[ti] && Number.isFinite(+c[vi])) out.set(c[ti], +c[vi]);
  }
  return out;
}

/** Banco do Japão: API oficial, sem chave. */
async function boj(): Promise<Series> {
  const body = JSON.parse(
    await get(`https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=json&lang=en&db=MD02&code=MAM1NAM2M2MO&startDate=${START_YEAR}01`),
  ) as { RESULTSET?: { VALUES: { SURVEY_DATES: number[]; VALUES: (number | null)[] } }[] };
  const v = body.RESULTSET?.[0]?.VALUES;
  if (!v) throw new Error("Banco do Japão sem dados");
  const out: Series = new Map();
  v.SURVEY_DATES.forEach((d, i) => {
    const x = v.VALUES[i];
    if (x != null) out.set(monthKey(Math.floor(d / 100), d % 100), x);
  });
  return out;
}

/** Bank of England: M4 (LPMAUYN), CSV com datas "31 Oct 2026". */
async function boe(): Promise<Series> {
  const csv = await get(
    `https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=01/Jan/${START_YEAR}&Dateto=now&SeriesCodes=LPMAUYN&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N`,
  );
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const out: Series = new Map();
  for (const line of csv.trim().split("\n").slice(1)) {
    const [d, v] = line.split(",");
    const [, mon, yr] = d.trim().split(" ");
    const m = MONTHS.indexOf(mon) + 1;
    if (m > 0 && Number.isFinite(+v)) out.set(monthKey(+yr, m), +v);
  }
  return out;
}

/** Último valor conhecido até o mês (inclusive), olhando no máximo `max` meses para trás. */
function asOf(s: Series, y: number, m: number, max = 3): number | null {
  for (let k = 0; k <= max; k++) {
    const mm = m - k;
    const key = mm >= 1 ? monthKey(y, mm) : monthKey(y - 1, 12 + mm);
    const v = s.get(key);
    if (v !== undefined) return v;
  }
  return null;
}

/** Série mensal em US$ trilhões. Meses mais recentes usam o último dado de quem ainda não publicou (até 3 meses). */
export function globalM2(): Promise<M2Point[]> {
  return cached("m2:global-ex-china", 12 * 3600_000, async () => {
    const [us, eu, jp, uk, usdPerEur, jpyPerEur, gbpPerEur] = await Promise.all([
      fedM2(),
      ecb("BSI/M.U2.Y.V.M20.X.1.U2.2300.Z01.E"),
      boj(),
      boe(),
      ecb("EXR/M.USD.EUR.SP00.A"),
      ecb("EXR/M.JPY.EUR.SP00.A"),
      ecb("EXR/M.GBP.EUR.SP00.A"),
    ]);
    // até o mês mais recente que alguma fonte já publicou
    const lastKey = [...us.keys(), ...eu.keys(), ...jp.keys(), ...uk.keys()].sort().at(-1)!;
    const [ly, lm] = lastKey.split("-").map(Number);
    const out: M2Point[] = [];
    for (let y = START_YEAR; y <= ly; y++) {
      for (let m = 1; m <= 12; m++) {
        if (y === ly && m > lm) break;
        const parts = {
          us: asOf(us, y, m),
          eu: asOf(eu, y, m),
          jp: asOf(jp, y, m),
          uk: asOf(uk, y, m),
          usdPerEur: asOf(usdPerEur, y, m),
          jpyPerEur: asOf(jpyPerEur, y, m),
          gbpPerEur: asOf(gbpPerEur, y, m),
        };
        if (Object.values(parts).some((v) => v === null)) continue;
        const p = parts as Record<keyof typeof parts, number>;
        const usd = {
          us: (p.us * 1e9) / 1e12,
          eu: (p.eu * 1e6 * p.usdPerEur) / 1e12,
          // ¥ -> € -> US$ e £ -> € -> US$ (taxas cruzadas do BCE)
          jp: ((p.jp * 1e8) / p.jpyPerEur) * p.usdPerEur / 1e12,
          uk: ((p.uk * 1e6) / p.gbpPerEur) * p.usdPerEur / 1e12,
        };
        out.push({ time: Date.UTC(y, m - 1, 1) / 1000, total: usd.us + usd.eu + usd.jp + usd.uk, ...usd });
      }
    }
    if (!out.length) throw new Error("M2 sem dados");
    return out;
  });
}
