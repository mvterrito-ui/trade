"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { describeAlert, type Alert, type AlertEvent } from "@/lib/alerts";
import { Icon } from "./Icons";
import { CloseButton, Eyebrow, IconButton, btn } from "./ui";

type Data = { alerts: Alert[]; events: AlertEvent[]; email: boolean; to: string };

type Props = { refreshKey: number; onNew: () => void };

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Lista de alertas do usuário, disparos recentes e aviso na tela quando algo dispara. */
export default function AlertsPanel({ refreshKey, onNew }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [toast, setToast] = useState<AlertEvent | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const lastSeen = useRef<number | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/alerts", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const d = (await res.json()) as Data;
    const newest = d.events[0]?.id ?? 0;
    if (lastSeen.current !== null && newest > lastSeen.current) setToast(d.events[0]);
    lastSeen.current = newest;
    setData(d);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const id = setInterval(load, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load, refreshKey]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 15_000);
    return () => clearTimeout(id);
  }, [toast]);

  const patch = async (id: string, active: boolean) => {
    await fetch(`/api/alerts/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active }) });
    load();
  };
  const remove = async (a: Alert) => {
    if (!window.confirm(`Apagar o alerta "${describeAlert(a)}"?`)) return;
    await fetch(`/api/alerts/${a.id}`, { method: "DELETE" });
    load();
  };
  const testEmail = async () => {
    setTestMsg("Enviando");
    const r = await fetch("/api/alerts/test-email", { method: "POST" }).then((x) => x.json()).catch(() => null);
    setTestMsg(
      r?.status === "enviado" ? `Enviado para ${r.to}. Confira a caixa de entrada (e o spam).` : r?.status === "sem e-mail" ? "E-mail ainda não configurado no servidor." : `Falhou: ${r?.status ?? "erro"}`,
    );
  };

  return (
    <>
      <div className="mx-4 my-1 h-px bg-line" />
      <div className="flex h-11 items-center justify-between px-4">
        <h2 className="text-[13px] font-semibold text-fg">Alertas</h2>
        <button type="button" onClick={onNew} className={btn.small}>
          <Icon.plus size={13} /> Novo
        </button>
      </div>

      {data && !data.email && (
        <div className="mx-3 mb-2 flex gap-2.5 rounded-lg border border-warn/25 bg-warn-soft p-2.5 text-xs leading-relaxed text-warn">
          <Icon.warning size={15} className="mt-px shrink-0" />
          <p>E-mail ainda não configurado. Por enquanto os alertas avisam só aqui na tela.</p>
        </div>
      )}

      <ul className="px-1.5">
        {data?.alerts.length === 0 && (
          <li className="flex flex-col items-center gap-1.5 px-4 py-6 text-center text-xs text-fg-3">
            <Icon.bell size={20} className="text-fg-4" />
            Nenhum alerta criado
          </li>
        )}
        {data?.alerts.map((a) => {
          const state = a.active ? "Ativo" : a.lastTriggeredAt && a.frequency === "once" ? "Disparado" : "Pausado";
          return (
            <li key={a.id} className="group flex items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors hover:bg-hover">
              <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${a.active ? "bg-accent-soft text-accent" : "bg-hover text-fg-4"}`}>
                {a.active ? <Icon.bell size={14} /> : <Icon.bellOff size={14} />}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={`text-[12.5px] leading-snug ${a.active ? "text-fg" : "text-fg-3"}`}>{describeAlert(a)}</span>
                <span className="text-[11px] text-fg-3">
                  {state} · {a.frequency === "every" ? "toda vez" : "uma vez"}
                  {a.lastTriggeredAt && ` · último ${fmtTime(a.lastTriggeredAt)}`}
                </span>
              </div>
              <div className="flex shrink-0 gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                <IconButton size="sm" label={a.active ? "Pausar alerta" : "Reativar alerta"} onClick={() => patch(a.id, !a.active)}>
                  {a.active ? <Icon.pause size={14} /> : <Icon.play size={14} />}
                </IconButton>
                <IconButton size="sm" label="Apagar alerta" danger onClick={() => remove(a)}>
                  <Icon.trash size={14} />
                </IconButton>
              </div>
            </li>
          );
        })}
      </ul>

      {!!data?.events.length && (
        <>
          <div className="mx-4 my-1 h-px bg-line" />
          <Eyebrow className="px-4 pb-1 pt-2.5">Disparados recentemente</Eyebrow>
          <ul className="px-4 pb-2">
            {data.events.slice(0, 8).map((e) => (
              <li key={e.id} className="flex gap-2 py-1.5 text-[11.5px] leading-snug">
                <span className="shrink-0 tabular-nums text-fg-3">{fmtTime(e.firedAt)}</span>
                <span className="min-w-0 flex-1 text-fg-2">
                  {e.message}
                  <span className={`ml-1 inline-flex items-center gap-0.5 ${e.emailStatus === "enviado" ? "text-up" : "text-fg-4"}`}>
                    <Icon.mail size={11} /> {e.emailStatus}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mx-4 my-1 h-px bg-line" />
      <div className="px-4 py-3">
        <button type="button" onClick={testEmail} className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-hover">
          <Icon.mail size={14} /> Enviar e-mail de teste
        </button>
        {testMsg && <p className="mt-1.5 text-[11px] text-fg-3">{testMsg}</p>}
      </div>

      {toast && (
        <div role="status" className="glass-strong fixed bottom-5 right-5 z-50 flex w-[360px] items-start gap-3 rounded-xl p-3.5 text-[13px]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warn-soft text-warn">
            <Icon.bell size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-fg">Alerta disparado</p>
            <p className="mt-0.5 text-fg-2">{toast.message}</p>
          </div>
          <CloseButton onClick={() => setToast(null)} label="Fechar aviso" />
        </div>
      )}
    </>
  );
}
