"use client";
import { useState } from "react";
import { PARTS, buildExport, type Part } from "@/core/exchange";
import { closedReason } from "@/core/rules";
import type { Pack } from "@/core/types";
import { Who, type Ctx } from "./shared";

const toDataUrl = async (src: string) => {
  const res = await fetch(src);
  if (!res.ok) return undefined;
  const blob = await res.blob();
  return new Promise<string>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsDataURL(blob);
  });
};

export function saveFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Выборочный перенос данных в другую копию штаба */
export function DataExport({ ctx, initial }: { ctx: Ctx; initial: string[] }) {
  const { db } = ctx;
  const allAgents = db.agents.map((a) => a.index);
  const [bugs, setBugs] = useState<string[]>(initial);
  const [agents, setAgents] = useState<number[]>(allAgents);
  const [parts, setParts] = useState<Part[]>(PARTS.map((p) => p.id));
  const [q, setQ] = useState("");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);

  const change = <T,>(set: (f: (l: T[]) => T[]) => void, v: T) => { setOut(""); set((l) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v])); };
  const list = db.bugs.filter((b) => `${b.id} ${b.title}`.toLowerCase().includes(q.trim().toLowerCase()));

  const build = async (sel: { bugs: string[]; agents: number[]; parts: Part[] }) => {
    setBusy(true);
    const packs: Pack[] = buildExport(db, sel);
    // Картинки вкладываются в JSON, чтобы в другой копии они не потерялись
    for (const p of packs) for (const s of p.shots ?? []) if (!s.dataUrl) s.dataUrl = await toDataUrl(`/screenshots/${s.file}`);
    setOut(packs.length ? JSON.stringify(packs, null, 1) : "");
    setEmpty(!packs.length);
    setBusy(false);
  };
  const size = out.length > 1_000_000 ? `${(out.length / 1_048_576).toFixed(1)} МБ` : `${Math.ceil(out.length / 1024)} КБ`;

  return (
    <div className="space-y-3 text-sm">
      <p className="text-ink-2">Выберите, что перенести. Полученный JSON вставьте (или загрузите файлом) в «Импорт отчётов» другой копии. Импорт только добавляет.</p>

      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="cap">1. Плашки багов ({bugs.length})</span>
          <button type="button" className="btn btn-sm" onClick={() => { setOut(""); setBugs(db.bugs.map((b) => b.id)); }}>Все</button>
          <button type="button" className="btn btn-sm" onClick={() => { setOut(""); setBugs(db.bugs.filter((b) => !closedReason(db, b)).map((b) => b.id)); }}>Только открытые</button>
          <button type="button" className="btn btn-sm" onClick={() => { setOut(""); setBugs([]); }}>Снять</button>
          <input aria-label="Поиск бага для экспорта" className="field ml-auto !py-1" placeholder="найти B-12…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="scroll-thin mt-1 max-h-40 overflow-auto rounded-lg border border-line p-1.5">
          {list.map((b) => (
            <label key={b.id} className="flex cursor-pointer items-start gap-2 px-1 py-0.5 hover:bg-paper-2">
              <input type="checkbox" className="mt-1" checked={bugs.includes(b.id)} onChange={() => change(setBugs, b.id)} />
              <span><b className="num">{b.id}</b> {b.title}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="cap">2. Что именно</div>
          {PARTS.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-start gap-2 py-0.5">
              <input type="checkbox" className="mt-1" checked={parts.includes(p.id)} onChange={() => change(setParts, p.id)} />
              <span>{p.label}</span>
            </label>
          ))}
          <div className="mt-1 flex gap-1.5">
            <button type="button" className="btn btn-sm" onClick={() => { setOut(""); setParts(PARTS.map((p) => p.id)); }}>Всё</button>
            <button type="button" className="btn btn-sm" onClick={() => { setOut(""); setParts(["card"]); }}>Только плашка</button>
            <button type="button" className="btn btn-sm" onClick={() => { setOut(""); setParts([]); }}>Снять</button>
          </div>
        </div>
        <div>
          <div className="cap">3. Чьи данные</div>
          {allAgents.map((i) => (
            <label key={i} className="flex cursor-pointer items-center gap-2 py-0.5">
              <input type="checkbox" checked={agents.includes(i)} onChange={() => change(setAgents, i)} />
              <Who db={db} i={i} />
            </label>
          ))}
          <p className="mt-1 text-xs text-ink-3">Для «отзыв одного агента»: отметьте только его и только «Отзывы». Плашка переносится от модели-автора бага.</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary disabled:opacity-40" disabled={busy || !agents.length || !parts.length} onClick={() => build({ bugs, agents, parts })}>{busy ? "Собираю…" : "Собрать выбранное"}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => build({ bugs: db.bugs.map((b) => b.id), agents: allAgents, parts: PARTS.map((p) => p.id) })}>Полный бэкап (все данные)</button>
      </div>

      {empty && <p className="font-bold text-med">Нечего экспортировать: выберите баги, модели и что именно переносить.</p>}

      {out && (
        <div>
          {out.length < 300_000
            ? <textarea readOnly aria-label="JSON экспорта" className="field num h-48 w-full !text-xs" value={out} onFocus={(e) => e.target.select()} />
            : <p className="rounded-lg bg-paper-2 p-2">Собрано {size} (со скриншотами) — скопируйте или скачайте файлом.</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => ctx.copy(out, "Экспорт данных")}>Скопировать</button>
            <button type="button" className="btn" onClick={() => saveFile("bughq-export.json", out, "application/json")}>Скачать .json</button>
            <span className="num text-xs text-ink-3">{size}</span>
          </div>
        </div>
      )}
    </div>
  );
}
