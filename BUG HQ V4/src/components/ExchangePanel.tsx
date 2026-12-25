// Мини-панель обмена: экспорт оценки разработчика (полный и только изменённый) и импорт пакетов агентов.
import { useEffect, useRef, useState } from "react";
import { copyText, devDelta, developerReport, download, parsePacks } from "../core/io";
import { agentTitle } from "../core/labels";
import type { Db, DevState, Pack } from "../core/types";

export type Tab = "export" | "import" | "agents";

interface Props {
  tab: Tab | null;
  onTab: (t: Tab | null) => void;
  db: Db;
  dev: DevState;
  imported: Pack[];
  nextSlot: number;
  onImport: (p: Pack[]) => void;
  onRemoveImported: (i: number) => void;
  onAgent: (index: number, patch: { name?: string; score?: number }) => void;
  /** Экспорт состоялся: запомнить момент */
  onExported: () => void;
  /** Завершить ход: текущие данные проекта считать уже полученными */
  onResetTurn: () => void;
  onToast: (t: string) => void;
}

type Mode = "delta" | "full";

export function ExchangePanel(p: Props) {
  const [mode, setMode] = useState<Mode>("delta");
  const [withJson, setWithJson] = useState(true);
  const [input, setInput] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const area = useRef<HTMLTextAreaElement>(null);
  const d = devDelta(p.dev, true, 0);
  const c = d.counts;
  const changed = c.marks + c.sev + c.comments + c.submitted + c.solutions + c.alerts + c.agents + c.groups + d.unset.length;
  const report = p.tab === "export" ? developerReport(p.db, p.dev, { withJson, delta: mode === "delta" }) : "";

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") p.onTab(null); };
    if (p.tab) window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [p.tab, p.onTab]);

  const copy = async () => {
    const ok = await copyText(report);
    if (!ok) area.current?.select();
    if (ok) p.onExported();
    p.onToast(ok ? (mode === "delta" ? "Изменения скопированы" : "Полная оценка скопирована") : "Выделено — нажмите Ctrl/⌘+C");
  };
  const save = () => {
    download("developer.json", JSON.stringify({ format: "sonic-qa-pack/1", developer: p.dev }, null, 2), "application/json");
    p.onExported();
  };

  const doImport = (text: string) => {
    const r = parsePacks(text);
    setErrors(r.errors);
    if (r.packs.length) {
      p.onImport(r.packs);
      setInput("");
      p.onToast(`Импортировано пакетов: ${r.packs.length}`);
    }
  };
  const files = async (list: FileList | null) => {
    if (!list) return;
    const packs: Pack[] = [];
    const errs: string[] = [];
    for (const f of Array.from(list)) {
      const r = parsePacks(await f.text());
      packs.push(...r.packs);
      errs.push(...r.errors.map((e) => `${f.name}: ${e}`));
    }
    setErrors(errs);
    if (packs.length) {
      p.onImport(packs);
      p.onToast(`Импортировано пакетов: ${packs.length}`);
    }
  };

  if (!p.tab) {
    return (
      <button type="button" onClick={() => p.onTab("export")} className="no-print fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border-2 border-ring bg-ink px-4 py-3 text-sm font-bold text-paper shadow-2xl hover:bg-ink-2">
        📤 Экспорт оценки
        <span className="num rounded-full bg-ring px-2 text-ink" title="изменено с прошлого хода">{changed}</span>
      </button>
    );
  }

  const tabs: [Tab, string][] = [["export", "Экспорт"], ["import", "Импорт"], ["agents", "Модели"]];
  const listed = new Set(p.db.agents.map((a) => a.index));
  const future = listed.has(p.nextSlot) ? [] : [p.nextSlot];
  const parts = [["отметок", c.marks], ["серьёзность", c.sev], ["отзывов", c.comments], ["решений", c.solutions], ["на GitHub", c.submitted], ["снято", d.unset.length], ["групп", c.groups], ["моделей", c.agents]] as [string, number][];

  return (
    <section aria-label="Обмен данными" className="no-print scroll-thin fixed bottom-3 right-3 z-40 flex max-h-[82vh] w-[min(560px,calc(100vw-24px))] flex-col overflow-y-auto rounded-2xl border-2 border-ink bg-paper p-4 shadow-2xl">
      <div className="flex items-center gap-1">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" onClick={() => p.onTab(k)} aria-pressed={p.tab === k} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${p.tab === k ? "bg-ink text-paper" : "hover:bg-paper-2"}`}>{label}</button>
        ))}
        <button type="button" onClick={() => p.onTab(null)} aria-label="Закрыть панель" className="ml-auto rounded-lg px-3 py-1.5 font-bold hover:bg-paper-2">✕</button>
      </div>

      {p.tab === "export" && (
        <div className="mt-3">
          <p className="text-sm text-ink-2">Что отправить следующему агенту. <b>Изменённое</b> — только новое с прошлого экспорта (данные проекта считаются уже полученными). <b>Полное</b> — вся оценка целиком.</p>
          <div className="mt-2 flex flex-wrap items-center gap-1 rounded-xl border border-line bg-white p-1 text-sm font-bold" role="tablist" aria-label="Что экспортировать">
            <button type="button" role="tab" aria-selected={mode === "delta"} onClick={() => setMode("delta")} className={`rounded-lg px-3 py-1.5 ${mode === "delta" ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper-2"}`}>Только изменённое <span className="num font-normal opacity-70">{changed}</span></button>
            <button type="button" role="tab" aria-selected={mode === "full"} onClick={() => setMode("full")} className={`rounded-lg px-3 py-1.5 ${mode === "full" ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper-2"}`}>Полный экспорт</button>
          </div>
          {mode === "delta" && (
            <p className="mt-2 text-xs text-ink-3">
              Изменено: {parts.filter(([, n]) => n > 0).map(([l, n]) => `${l} ${n}`).join(" · ") || "ничего"}.
              {p.dev.exportedAt ? ` Последний экспорт: ${new Date(p.dev.exportedAt).toLocaleString("ru-RU")}.` : " Экспорта ещё не было."}
            </p>
          )}
          <textarea ref={area} readOnly value={report} rows={12} aria-label="Текст оценки разработчика" onFocus={(e) => e.currentTarget.select()} className="num mt-2 w-full rounded-xl border border-line bg-white p-3 text-xs" />
          <label className="mt-1 flex items-center gap-2 text-sm font-bold text-ink-2">
            <input type="checkbox" checked={withJson} onChange={(e) => setWithJson(e.target.checked)} className="h-4 w-4 accent-[#0b57d0]" />
            Добавить машинный блок (агент импортирует без потерь)
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="rounded-xl bg-blue px-4 py-2 text-sm font-bold text-white hover:bg-blue-deep">Скопировать {mode === "delta" ? "изменения" : "всё"}</button>
            <button type="button" onClick={save} className="rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold hover:bg-paper-2">developer.json</button>
          </div>
          <div className="mt-3 rounded-xl bg-paper-2/70 p-3 text-xs text-ink-2">
            <b>Переданные данные проекта уже есть у агентов.</b> Когда агент закончит ход и его отметки попадут в проект, нажмите «Завершить ход»: счётчик изменений обнулится, и следующий экспорт покажет только новое.{" "}
            <button type="button" onClick={() => { p.onResetTurn(); p.onToast("Ход завершён: счётчик изменений обнулён"); }} className="mt-1.5 block rounded-lg border border-line bg-white px-3 py-1 font-bold hover:bg-paper">Завершить ход (обнулить счётчик)</button>
          </div>
        </div>
      )}

      {p.tab === "import" && (
        <div className="mt-3">
          <p className="text-sm text-ink-2">Пакет агента или developer.json: чистый JSON либо любой текст с блоком ```json. Баги не удаляются и не перезаписываются чужими.</p>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={8} aria-label="Текст для импорта" placeholder='{"format":"sonic-qa-pack/1","agent":{"index":5,...},"reviews":[...]}' className="num mt-2 w-full rounded-xl border border-line bg-white p-3 text-xs outline-none focus:border-blue" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => doImport(input)} disabled={!input.trim()} className="rounded-xl bg-blue px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Импортировать текст</button>
            <label className="cursor-pointer rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold hover:bg-paper-2">
              Выбрать файлы
              <input type="file" multiple accept=".json,.txt,.md" className="sr-only" onChange={(e) => { void files(e.target.files); e.target.value = ""; }} />
            </label>
          </div>
          {errors.length > 0 && <ul role="alert" className="mt-2 rounded-xl bg-crit/10 p-3 text-xs text-crit">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
          {p.imported.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {p.imported.map((k, i) => (
                <li key={i} className="flex items-center gap-2 rounded-lg bg-white px-3 py-1.5">
                  <span>{k.agent ? agentTitle(k.agent) : "Данные разработчика"}: багов {k.bugs?.length ?? 0}, отзывов {k.reviews?.length ?? 0}, тестов {k.tests?.length ?? 0}</span>
                  <button type="button" onClick={() => p.onRemoveImported(i)} className="ml-auto text-xs font-bold text-crit hover:underline">убрать</button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-ink-3">Импорт живёт в этом браузере. Чтобы закрепить его в проекте, положите файл в src/data/packs/.</p>
        </div>
      )}

      {p.tab === "agents" && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-ink-2">Имя и индекс эффективности (1–10) моделей. Их можно вписать заранее, до пакета агента: имя попадёт в экспорт и в тексты issues. Оценка задаёт вес голоса в вердикте, серьёзности и выборе решения.</p>
          {[...p.db.agents.map((a) => a.index), ...future].map((i) => {
            const a = p.db.agents.find((x) => x.index === i);
            const cur = p.dev.agents[i] ?? {};
            const name = cur.name ?? a?.name ?? "";
            const score = cur.score ?? a?.score ?? null;
            const pending = !a || (!a.name && !a.score && p.db.reviews.every((r) => r.agentIndex !== i) && p.db.bugs.every((b) => b.authorIndex !== i) && p.db.tests.every((t) => t.agentIndex !== i));
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <span className="num w-9 font-extrabold">№{i}</span>
                <input aria-label={`Название модели №${i}`} value={name} placeholder={pending ? "следующий агент: название модели" : "название модели"} onChange={(e) => p.onAgent(i, { name: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-1.5 text-sm" />
                <select aria-label={`Оценка модели №${i}`} value={score ?? ""} onChange={(e) => p.onAgent(i, { score: e.target.value ? Number(e.target.value) : undefined })} className="rounded-lg border border-line bg-white px-2 py-1.5 text-sm">
                  <option value="">—</option>
                  {Array.from({ length: 10 }, (_, k) => <option key={k} value={k + 1}>{k + 1}/10</option>)}
                </select>
                {pending && <span className="w-full pl-11 text-xs text-ink-3">ожидается: отзывов и багов пока нет</span>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
