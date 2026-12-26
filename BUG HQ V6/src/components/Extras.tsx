"use client";
import { useState } from "react";
import { PROJECT } from "@/core/labels";
import { testBug } from "@/core/rules";
import type { Db } from "@/core/types";
import { fullName } from "./shared";

// Восстановлено из V1: ручные проверки, методика и рекомендации (в V2–V4 были потеряны).
const MANUAL: [string, string][] = [
  ["B-04", "Дождаться клеткования изумруда, обновить страницу — на месте камня и в клетке два экземпляра."],
  ["B-05", "Положить в карман изумруд, выйти за границу мира: выпавший камень за пределами досягаемости."],
  ["B-10", 'social.worldEvents = "abc" в сейве → миникарта и автосейв останавливаются, Esc дёргает паузу.'],
  ["B-14", "В окне импорта сейва нажать стрелки, пробел, Tab и Esc."],
  ["B-18", "Открыть карту (M) рядом с бадником и подождать несколько секунд."],
  ["B-22", "Свернуть вкладку на минуту и вернуться — первый кадр даёт залп нот."],
  ["B-23", "Подвигать ползунок громкости в настройках — фриз от перекомпиляции шейдеров."],
];
const ADVICE = [
  "Версия схемы сейва и один модуль миграций: сейчас миграции разбросаны по конструктору Game.",
  "Headless-набор в CI: node tests/out.mjs должен возвращать ненулевой код при провале.",
  "Разнести game.ts (8 286 строк): сохранения, диалоги и экономику — по отдельным модулям.",
  "Настройка «Тряска камеры» для чувствительных к ней игроков.",
  "Обработка возврата в вкладку: не накапливать аудио и таймеры за время отсутствия.",
];

export function Extras({ db, suites, openBug }: { db: Db; suites: { agent: string; file: string }[]; openBug: (id: string) => void }) {
  const [agent, setAgent] = useState(0);
  const [status, setStatus] = useState("ALL");
  const rows = db.tests.filter((t) => (!agent || t.agentIndex === agent) && (status === "ALL" || t.status === status));
  return (
    <>
      <section id="tests" className="scroll-mt-4">
        <h2 className="text-3xl font-black">Проверки агентов</h2>
        <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-white/80">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
            <select aria-label="Чьи тесты" className="field" value={agent} onChange={(e) => setAgent(Number(e.target.value))}>
              <option value={0}>Все модели</option>
              {db.agents.map((a) => <option key={a.index} value={a.index}>{fullName(db, a.index)}</option>)}
            </select>
            <select aria-label="Результат" className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ALL">Любой результат</option><option value="FAIL">FAIL — проблема</option><option value="PASS">PASS — не воспроизвелось</option><option value="INFO">INFO</option>
            </select>
            <span className="num ml-auto text-sm text-ink-3">{rows.length} из {db.tests.length}</span>
          </div>
          <div className="scroll-thin max-h-[480px] overflow-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="sticky top-0 bg-paper-2 text-xs uppercase text-ink-3"><tr><th className="px-4 py-2">#</th><th className="px-2">Проверка</th><th className="px-2">Итог</th><th className="px-4">Детали</th></tr></thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={`${t.agentIndex}-${t.id}`} className="border-t border-line align-top">
                    <td className="num px-4 py-2 font-bold">№{t.agentIndex}·{t.id}</td>
                    <td className="px-2 py-2">{t.name} {testBug(db, t) && <button type="button" className="num rounded bg-paper-2 px-1.5 text-xs font-bold text-blue-deep" onClick={() => openBug(testBug(db, t)!)}>→ {testBug(db, t)}</button>}</td>
                    <td className={`num px-2 py-2 font-extrabold ${t.status === "PASS" ? "text-low" : t.status === "FAIL" ? "text-crit" : "text-med"}`}>{t.status}</td>
                    <td className="px-4 py-2 text-ink-2">{t.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-1.5 border-t border-line px-4 py-3 text-xs">
            <b>Скрипты:</b>
            {suites.map((s) => <a key={s.agent + s.file} className="num rounded bg-paper-2 px-1.5 py-0.5 text-blue-deep hover:bg-blue-soft" href={`/api/suites/${s.agent}/${s.file}`}>{s.agent}/{s.file.replace(/\.txt$/, "")}</a>)}
          </div>
        </div>
      </section>
      <section id="method" className="scroll-mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white/80 p-4">
          <h2 className="text-lg font-extrabold">Проверить вручную в браузере</h2>
          <ul className="mt-2 space-y-1.5 text-sm">{MANUAL.map(([id, t]) => <li key={id}><button type="button" className="num mr-1.5 rounded bg-paper-2 px-1.5 text-xs font-bold text-blue-deep" onClick={() => openBug(id)}>{id}</button>{t}</li>)}</ul>
          <h2 className="mt-4 text-lg font-extrabold">Запустить тесты агента №1</h2>
          <pre className="codeblock mt-2">{`npm install\nmkdir tests   # сюда qa.ts из «Скрипты»\nnpx esbuild tests/qa.ts --bundle --platform=node --format=esm --outfile=tests/out.mjs\nnode tests/out.mjs`}</pre>
        </div>
        <div className="rounded-2xl border border-line bg-white/80 p-4 text-sm">
          <h2 className="text-lg font-extrabold">Методика</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Проверяется репозиторий {PROJECT.repo}, коммит {PROJECT.commit}.</li>
            <li>№1: чтение кода и headless-тесты без браузера; №2–№4: пробы на работающей игре.</li>
            <li>Значки: первый — есть ли баг, второй — годится ли решение (✅ да · ⚠️ спорно · ⛔ нет).</li>
            <li>Серьёзность — среднее по оценкам с весом модели; разработчик может зафиксировать свою.</li>
          </ul>
          <h2 className="mt-4 text-lg font-extrabold">Рекомендации — не баги, но стоит сделать</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">{ADVICE.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      </section>
    </>
  );
}
