"use client";
import { useState } from "react";
import { developerReport, fullReport } from "@/core/issue";
import { DataExport, saveFile } from "./DataExport";
import { closedReason, missingReviews } from "@/core/rules";
import type { DevState, Snapshot } from "@/core/types";
import type { Ctx } from "./shared";
import type { ImportResult } from "@/server/store";

export type Tab = "export" | "data" | "import" | "report" | "agents";

/** Отчёт .md: показываем текст прямо в панели — скачивание в превью-окне браузер может блокировать */
function Report({ ctx }: { ctx: Ctx }) {
  const text = fullReport(ctx.db);
  return (
    <div>
      <p className="text-sm text-ink-2">Все баги: сначала открытые по серьёзности, затем архив.</p>
      <textarea readOnly aria-label="Текст отчёта .md" className="field num mt-2 h-72 w-full !text-xs" value={text} onFocus={(e) => e.target.select()} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => ctx.copy(text, "Отчёт .md")}>Скопировать</button>
        <button type="button" className="btn" onClick={() => saveFile("SONIC_BUG_REPORT.md", text, "text/markdown")}>Скачать .md</button>
        <a className="btn" href="/api/report" target="_blank" rel="noreferrer">Открыть в новой вкладке ↗</a>
      </div>
    </div>
  );
}

function Export({ ctx, exported, canUndo }: { ctx: Ctx; exported: DevState; canUndo: boolean }) {
  const [mode, setMode] = useState<"delta" | "full">("delta");
  const report = developerReport(ctx.db, exported, mode);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`btn ${mode === "delta" ? "btn-primary" : ""}`} onClick={() => setMode("delta")}>Только изменённое на этом ходу</button>
        <button type="button" className={`btn ${mode === "full" ? "btn-primary" : ""}`} onClick={() => setMode("full")}>Полный экспорт оценки</button>
      </div>
      <textarea readOnly aria-label="Текст экспорта" className="field num mt-3 h-64 w-full !text-xs" value={report.text} onFocus={(e) => e.target.select()} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => ctx.copy(report.text, "Экспорт оценки")}>Скопировать</button>
        <button type="button" className="btn" disabled={report.empty && mode === "delta"} onClick={() => ctx.act({ type: "markExported" })}>✓ Отправил агенту — начать новый ход</button>
        {canUndo && <button type="button" className="btn" onClick={() => ctx.act({ type: "undoExported" })}>Вернуть прошлую точку отсчёта</button>}
      </div>
      <p className="mt-2 text-xs text-ink-3">«Изменённое» считается от последней кнопки «Отправил агенту». Само копирование ничего не сбрасывает, поэтому изменения не потеряются.</p>
    </div>
  );
}

const readFile = (f: File, as: "text" | "url") => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.onerror = () => rej(r.error);
  if (as === "text") r.readAsText(f); else r.readAsDataURL(f);
});

function Import({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [checked, setChecked] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const res = await fetch("/api/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, dryRun }) });
      const j = (await res.json()) as ImportResult;
      setResult(j);
      setChecked(dryRun && j.ok ? text : "");
      if (j.applied) onDone();
    } catch {
      setResult({ ok: false, applied: false, errors: ["сервер не ответил"], lines: [] });
    }
    setBusy(false);
  };

  // Несколько JSON-файлов объединяются; картинки подставляются в shots[].dataUrl по имени файла.
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const all = [...files];
    const images = new Map<string, string>();
    for (const f of all.filter((f) => f.type.startsWith("image/"))) images.set(f.name, await readFile(f, "url"));
    const texts = await Promise.all(all.filter((f) => !f.type.startsWith("image/")).map((f) => readFile(f, "text")));
    const json = (t: string) => /^\s*[[{]/.test(t);
    let out = texts.length === 1 ? texts[0] : texts.map((t) => (json(t) ? "```json\n" + t.trim() + "\n```" : t)).join("\n\n");
    if (images.size) {
      try {
        const packs = texts.flatMap((t) => [JSON.parse(t)].flat());
        for (const p of packs) for (const s of p.shots ?? []) if (images.has(s.file)) s.dataUrl = images.get(s.file);
        out = JSON.stringify(packs);
      } catch { setResult({ ok: false, applied: false, errors: ["чтобы приложить картинки, выберите их вместе с .json пакетами"], lines: [] }); }
    }
    setText(out);
  };

  return (
    <div>
      <p className="text-sm text-ink-2">Вставьте JSON пакета (или текст с блоком <code>```json</code>) либо выберите файлы. Импорт только добавляет: существующие записи не меняются и не удаляются.</p>
      <input type="file" multiple accept=".json,.md,.txt,image/png,image/jpeg,image/webp" aria-label="Файлы пакетов" className="mt-2 text-sm" onChange={(e) => onFiles(e.target.files)} />
      <textarea aria-label="Текст пакета" className="field num mt-2 h-48 w-full !text-xs" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn" disabled={busy || !text.trim()} onClick={() => run(true)}>1. Проверить</button>
        <button type="button" className="btn btn-primary disabled:opacity-40" disabled={busy || !text.trim() || checked !== text} onClick={() => run(false)}>2. Импортировать</button>
        <a className="btn ml-auto" href="/api/import" target="_blank" rel="noreferrer">Скачать импортированное (JSON)</a>
      </div>
      {result && (
        <div className={`mt-3 rounded-xl border p-3 text-sm ${result.ok ? "border-low bg-low/5" : "border-crit bg-crit/5"}`}>
          <b>{result.applied ? "Импортировано" : result.ok ? "Проверка пройдена (ещё не записано)" : "Ошибка"}</b>
          <ul className="list-disc pl-5">{[...result.errors, ...result.lines].map((l, i) => <li key={i}>{l}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Agents({ ctx }: { ctx: Ctx }) {
  const { db, act } = ctx;
  const last = Math.max(0, ...db.agents.map((a) => a.index));
  const indices = [...new Set([...db.agents.map((a) => a.index), last + 1, ...Object.keys(db.dev.agents).map(Number)])].sort((a, b) => a - b);
  const open = db.bugs.filter((b) => !closedReason(db, b)).length;
  return (
    <div>
      <p className="text-sm text-ink-2">Имя и оценку модели (1–10) ставит главный разработчик; они попадают в карточки, issue и экспорт. Сейчас открытых багов: {open}.</p>
      <div className="mt-3 space-y-2">
        {indices.map((i) => {
          const a = db.agents.find((x) => x.index === i);
          const miss = a ? missingReviews(db, i) : [];
          return (
            <form key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-paper/50 p-2" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act({ type: "agent", index: i, name: String(f.get("name")), score: Number(f.get("score")) || null });
            }}>
              <b className="w-16">№{i}</b>
              <input name="name" aria-label={`Название модели №${i}`} placeholder="название модели" defaultValue={db.dev.agents[i]?.name ?? a?.name ?? ""} className="field w-56" />
              <input name="score" aria-label={`Оценка модели №${i}`} type="number" min={1} max={10} placeholder="1–10" defaultValue={db.dev.agents[i]?.score ?? a?.score ?? ""} className="field w-20" />
              <button type="submit" className="btn btn-sm">Сохранить</button>
              <span className="text-xs text-ink-3">
                {a ? `багов ${db.bugs.filter((b) => b.authorIndex === i).length} · отзывов ${db.reviews.filter((r) => r.agentIndex === i).length}` : "следующий агент"}
                {miss.length > 0 && <span className="text-med"> · не оценил: {miss.join(", ")}</span>}
              </span>
            </form>
          );
        })}
      </div>
    </div>
  );
}

export function Panel({ tab, setTab, ctx, snap, reload, preset }: { tab: Tab; setTab: (t: Tab | null) => void; ctx: Ctx; snap: Snapshot; reload: () => void; preset: string[] }) {
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-auto bg-ink/50 p-4" onClick={() => setTab(null)}>
      <div role="dialog" aria-modal="true" className="w-full max-w-3xl rounded-2xl border border-line bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex flex-wrap gap-2">
          {([["export", "Экспорт оценки"], ["data", "Экспорт данных"], ["import", "Импорт отчётов"], ["report", "Отчёт .md"], ["agents", "Модели"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" className={`btn ${tab === id ? "!border-ink !bg-ink text-paper" : ""}`} onClick={() => setTab(id)}>{label}</button>
          ))}
          <button type="button" className="btn ml-auto" onClick={() => setTab(null)}>Закрыть ✕</button>
        </div>
        {tab === "export" && <Export ctx={ctx} exported={snap.exported} canUndo={snap.canUndoExport} />}
        {tab === "data" && <DataExport key={preset.join()} ctx={ctx} initial={preset} />}
        {tab === "import" && <Import onDone={reload} />}
        {tab === "report" && <Report ctx={ctx} />}
        {tab === "agents" && <Agents ctx={ctx} />}
      </div>
    </div>
  );
}
