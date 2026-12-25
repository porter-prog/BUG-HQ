import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import hero from "./assets/hero.jpg";
import qaSuite from "./report/qa-suite.txt?raw";
import { BUGS_A } from "./report/bugsA";
import { BUGS_B } from "./report/bugsB";
import { TESTS } from "./report/testsData";
import { CATEGORIES, CAT_LABEL, REPO, SEVERITIES, SEV_LABEL, VERIFY_LABEL, type Bug, type Category, type Severity, type Verify } from "./report/types";
import { allIssuesMarkdown, copyText, download, fullReportMarkdown } from "./report/issue";
import { BugCard } from "./components/BugCard";
import { Sidebar } from "./components/Sidebar";
import { TestsTable } from "./components/TestsTable";
import { ErrorBoundary } from "./components/ErrorBoundary";

const BUGS: Bug[] = [...BUGS_A, ...BUGS_B];
const LS_KEY = "sonic-qa-report-submitted";
const NEW_ISSUE = "https://github.com/porter-prog/Sonic-game/issues/new";

function loadSubmitted(): string[] {
  try {
    const raw = localStorage.getItem(LS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const MANUAL: { bug: string; text: string }[] = [
  { bug: "B-04", text: "Дождаться клеткования изумруда, обновить страницу — на месте камня и в клетке два экземпляра." },
  { bug: "B-05", text: "Положить в карман изумруд, выйти за границу мира: выпавший камень за пределами досягаемости." },
  { bug: "B-10", text: "social.worldEvents = \"abc\" в сейве → миникарта и автосейв останавливаются, Esc дёргает паузу." },
  { bug: "B-14", text: "В окне импорта сейва нажать стрелки, пробел, Tab и Esc." },
  { bug: "B-18", text: "Открыть карту (M) рядом с бадником и подождать несколько секунд." },
  { bug: "B-22", text: "Свернуть вкладку на минуту и вернуться — первый кадр даёт залп нот." },
  { bug: "B-23", text: "Подвигать ползунок громкости в настройках — фриз от перекомпиляции шейдеров." },
];

const noop = () => undefined;

function Report() {
  const [sev, setSev] = useState<Set<Severity>>(() => new Set(SEVERITIES));
  const [cat, setCat] = useState<Category | "all">("all");
  const [ver, setVer] = useState<Verify | "all">("all");
  const [hideSubmitted, setHideSubmitted] = useState(false);
  const [showCode, setShowCode] = useState(true);
  const [q, setQ] = useState("");
  const [submitted, setSubmitted] = useState<string[]>(loadSubmitted);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(submitted));
    } catch {
      /* storage unavailable */
    }
  }, [submitted]);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const toggleSubmitted = useCallback((id: string) => setSubmitted((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])), []);

  const sevCounts = useMemo(() => Object.fromEntries(SEVERITIES.map((s) => [s, BUGS.filter((b) => b.severity === s).length])) as Record<Severity, number>, []);
  const catCounts = useMemo(() => Object.fromEntries(CATEGORIES.map((c) => [c, BUGS.filter((b) => b.category === c).length])) as Record<Category, number>, []);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return BUGS.filter(
      (b) =>
        sev.has(b.severity) &&
        (cat === "all" || b.category === cat) &&
        (ver === "all" || b.verify.includes(ver)) &&
        (!hideSubmitted || !submitted.includes(b.id)) &&
        (!needle || [b.id, b.title, b.summary, b.cause, ...b.files, ...(b.tests ?? [])].join(" ").toLowerCase().includes(needle)),
    );
  }, [sev, cat, ver, hideSubmitted, submitted, q]);

  const groups = useMemo(() => CATEGORIES.map((c) => [c, filtered.filter((b) => b.category === c)] as const).filter(([, list]) => list.length > 0), [filtered]);
  const indexOf = useMemo(() => new Map(filtered.map((b, i) => [b.id, i])), [filtered]);

  const resetFilters = useCallback(() => {
    setSev(new Set(SEVERITIES));
    setCat("all");
    setVer("all");
    setHideSubmitted(false);
    setQ("");
  }, []);

  const openBug = useCallback(
    (id: string) => {
      const jump = () => {
        const el = document.getElementById(`bug-${id}`);
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        el.animate([{ boxShadow: "0 0 0 4px #f2c200" }, { boxShadow: "0 0 0 0 rgba(242,194,0,0)" }], { duration: 1600, easing: "ease-out" });
      };
      if (document.getElementById(`bug-${id}`)) jump();
      else {
        resetFilters();
        requestAnimationFrame(() => requestAnimationFrame(jump));
      }
    },
    [resetFilters],
  );

  const copyAll = async () => {
    const pending = BUGS.filter((b) => !submitted.includes(b.id));
    const list = pending.length ? pending : BUGS;
    const ok = await copyText(allIssuesMarkdown(list));
    showToast(ok ? `Скопировано ${list.length} issues одним текстом` : "Не удалось скопировать — скачайте .md");
  };
  const downloadMd = () => download("SONIC-GAME_BUG_REPORT.md", fullReportMarkdown(BUGS, TESTS));
  const downloadTests = () => download("qa.ts", qaSuite, "text/plain;charset=utf-8");

  const failN = TESTS.filter((t) => t.status === "FAIL").length;
  const passN = TESTS.filter((t) => t.status === "PASS").length;
  const infoN = TESTS.filter((t) => t.status === "INFO").length;
  const highN = sevCounts.crit + sevCounts.high;

  const stats: [string, string][] = [
    [String(BUGS.length), "багов найдено"],
    [String(highN), "критических и высоких"],
    [`${failN}/${TESTS.length}`, "проверок провалено"],
    ["0", "ошибок типов (tsc)"],
  ];

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-paper">
        <div className="flex h-1.5" title={`${passN} из ${TESTS.length} проверок пройдено`} aria-hidden="true">
          <div className="bg-blue" style={{ width: `${Math.round((passN / TESTS.length) * 100)}%` }} />
          <div className="flex-1 bg-ring" />
        </div>
        <div className="mx-auto grid max-w-[1320px] gap-10 px-4 pb-10 pt-8 md:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:items-center lg:pb-14 lg:pt-12">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-extrabold uppercase tracking-[0.18em] text-blue-deep">
              <span>QA Review</span>
              <span className="h-1 w-1 rounded-full bg-ink-3" aria-hidden="true" />
              <span className="normal-case tracking-normal">{REPO.name}</span>
              <span className="h-1 w-1 rounded-full bg-ink-3" aria-hidden="true" />
              <span className="num normal-case tracking-normal">commit {REPO.commit}</span>
            </div>
            <h1 className="mt-5" aria-label="Total Bug Report">
              <span className="stroke-title block text-[clamp(44px,8vw,96px)]" aria-hidden="true" data-text="TOTAL BUG">TOTAL BUG</span>
              <span className="stroke-title block text-[clamp(44px,8vw,96px)]" aria-hidden="true" data-text="REPORT">REPORT</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2">
              Полный разбор low-poly игры про Соника: чтение кода, headless-тесты и разбор каждой ошибки — с шагами воспроизведения, причиной и готовым исправлением.
            </p>
            <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map(([v, l]) => (
                <div key={l} className="rounded-xl border border-line bg-white/70 px-4 py-3">
                  <dt className="text-xs font-bold uppercase tracking-wider text-ink-3">{l}</dt>
                  <dd className="num mt-1 text-3xl font-black text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <nav className="mt-6 flex flex-wrap gap-2 text-sm font-bold" aria-label="Разделы">
              {([["#bugs", "Баги"], ["#tests", "Результаты тестов"], ["#verify", "Как проверить"], ["#method", "Методика"]] as [string, string][]).map(([href, label]) => (
                <a key={href} href={href} className="rounded-xl border border-line bg-white/80 px-4 py-2 text-ink hover:border-ink-3 hover:bg-paper-2">
                  {label}
                </a>
              ))}
              <button type="button" onClick={downloadMd} className="rounded-xl bg-blue px-4 py-2 text-white hover:bg-blue-deep">
                Скачать отчёт .md
              </button>
            </nav>
          </div>
          <figure className="relative mx-auto w-full max-w-[520px]">
            <img
              src={hero}
              alt="Low-poly Emerald Plains Zone: зелёные холмы, петля, золотые кольца"
              className="aspect-[4/3] w-full rounded-2xl border-4 border-white object-cover shadow-[0_22px_44px_-22px_rgba(21,34,56,0.6)] lg:rotate-2"
            />
            <div className="absolute -bottom-3 left-4 -rotate-3 rounded-md border-2 border-crit bg-paper px-3 py-1 font-display text-sm font-black uppercase italic tracking-wider text-crit shadow-sm">
              {BUGS.length} дефектов
            </div>
            <figcaption className="mt-5 text-xs leading-relaxed text-ink-3">
              Репозиторий на коммите {REPO.commit} · {REPO.gameTsLines.toLocaleString("ru-RU")} строк в game.ts · сборка {REPO.bundle}
            </figcaption>
          </figure>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1320px] gap-8 px-4 py-8 md:px-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-10">
        <Sidebar
          sev={sev}
          onSev={(s) => setSev((old) => { const n = new Set(old); if (n.has(s)) n.delete(s); else n.add(s); return n; })}
          cat={cat}
          onCat={setCat}
          ver={ver}
          onVer={setVer}
          hideSubmitted={hideSubmitted}
          onHideSubmitted={setHideSubmitted}
          q={q}
          onQ={setQ}
          showCode={showCode}
          onShowCode={setShowCode}
          sevCounts={sevCounts}
          catCounts={catCounts}
          submitted={submitted.length}
          total={BUGS.length}
          shown={filtered.length}
          onReset={resetFilters}
        />

        <div className="min-w-0 space-y-10">
          <div className="flex gap-3 rounded-2xl border border-ring/70 border-l-4 border-l-ring bg-white/80 p-4">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ring font-display text-sm font-black text-ink" aria-hidden="true">!</div>
            <p className="leading-relaxed text-ink-2">
              <b className="text-ink">Issues на GitHub я создать не могу</b> — для этого нужен токен доступа к репозиторию. Поэтому каждая карточка содержит готовый текст: нажмите «Скопировать issue» и вставьте на странице{" "}
              <a href={NEW_ISSUE} target="_blank" rel="noreferrer" className="font-bold text-blue-deep underline decoration-ring decoration-2 underline-offset-2 hover:text-blue">New issue</a>.
              Отмечайте отправленные — прогресс сохранится в браузере.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copyAll} className="rounded-xl border border-line bg-white/80 px-4 py-2 text-sm font-bold hover:bg-paper-2">Скопировать все issues</button>
            <button type="button" onClick={downloadMd} className="rounded-xl border border-line bg-white/80 px-4 py-2 text-sm font-bold hover:bg-paper-2">Скачать отчёт .md</button>
            <button type="button" onClick={downloadTests} className="rounded-xl border border-line bg-white/80 px-4 py-2 text-sm font-bold hover:bg-paper-2">Скачать тесты (qa.ts)</button>
          </div>

          <section id="bugs" className="scroll-mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-3xl font-black tracking-tight">Баги <span className="num text-xl font-bold text-ink-3">{filtered.length}</span></h2>
              <p className="text-sm text-ink-3">По категориям, внутри — от серьёзных к мелким</p>
            </div>
            <div className="mt-5 space-y-8">
              {groups.map(([c, list], gi) => (
                <div key={c}>
                  <div className="mb-3 flex items-center gap-3">
                    <span className="num text-sm font-bold text-ink-3">{String(gi + 1).padStart(2, "0")}</span>
                    <h3 className="text-lg font-extrabold">{CAT_LABEL[c]}</h3>
                    <span className="num rounded-full bg-paper-2 px-2 py-0.5 text-xs font-bold text-ink-2">{list.length}</span>
                    <div className="h-px flex-1 bg-line" />
                  </div>
                  <div className="space-y-4">
                    {list.map((b) => (
                      <BugCard key={b.id} bug={b} index={indexOf.get(b.id) ?? 0} showCode={showCode} submitted={submitted.includes(b.id)} onToggleSubmitted={toggleSubmitted} onCopied={noop} />
                    ))}
                  </div>
                </div>
              ))}
              {!filtered.length && (
                <div className="rounded-2xl border border-dashed border-line bg-white/60 p-10 text-center">
                  <div className="text-lg font-extrabold">По этим условиям ничего не найдено</div>
                  <p className="mt-1 text-sm text-ink-3">Сбросьте фильтры или измените запрос.</p>
                  <button type="button" onClick={resetFilters} className="mt-4 rounded-xl bg-blue px-5 py-2 font-bold text-white hover:bg-blue-deep">Сбросить фильтры</button>
                </div>
              )}
            </div>
          </section>

          <section id="tests" className="scroll-mt-4">
            <h2 className="text-3xl font-black tracking-tight">Результаты тестов</h2>
            <p className="mt-2 max-w-3xl text-ink-2">
              {TESTS.length} headless-проверок без браузера: сейвы и импорт, социальные данные, инвентарь, миссии, диалоги и действия (931 статических и динамических, 1260 сгенерированных), разметка мира, музыкальный шедулер.
              Провалено <b className="text-crit">{failN}</b>, пройдено <b className="text-low">{passN}</b>, информационных <b className="text-med">{infoN}</b>.
            </p>
            <div className="mt-5">
              <TestsTable tests={TESTS} q={q} onOpenBug={openBug} />
            </div>
          </section>

          <section id="verify" className="scroll-mt-4">
            <h2 className="text-3xl font-black tracking-tight">Как проверить</h2>
            <div className="mt-5 grid gap-5 xl:grid-cols-2">
              <div className="rounded-2xl border border-line bg-white/80 p-5">
                <h3 className="text-lg font-extrabold">Запустить тесты у себя</h3>
                <p className="mt-1 text-sm text-ink-2">Скачайте <button type="button" onClick={downloadTests} className="font-bold text-blue-deep underline decoration-ring decoration-2 underline-offset-2">qa.ts</button> и положите его в папку <span className="num rounded bg-paper-2 px-1">tests/</span> репозитория.</p>
                <pre className="codeblock mt-3">{`npm install
mkdir tests            # и сохранить qa.ts сюда
npx esbuild tests/qa.ts --bundle --platform=node --format=esm --outfile=tests/out.mjs
node tests/out.mjs`}</pre>
              </div>
              <div className="rounded-2xl border border-line bg-white/80 p-5">
                <h3 className="text-lg font-extrabold">Проверить вручную в браузере</h3>
                <ul className="mt-2 space-y-2 text-sm">
                  {MANUAL.map((m) => (
                    <li key={m.bug} className="flex gap-2.5">
                      <button type="button" onClick={() => openBug(m.bug)} className="num h-fit shrink-0 rounded bg-paper-2 px-1.5 text-xs font-bold text-blue-deep hover:bg-blue-soft">{m.bug}</button>
                      <span className="text-ink-2">{m.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section id="method" className="scroll-mt-4">
            <h2 className="text-3xl font-black tracking-tight">Методика и рекомендации</h2>
            <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-ink-2">
              <li><b className="text-ink">Сборка и типы:</b> <span className="num rounded bg-paper-2 px-1">npx tsc --noEmit</span> — 0 ошибок; <span className="num rounded bg-paper-2 px-1">npm run build</span> — успешно, один HTML на {REPO.bundle}.</li>
              <li><b className="text-ink">Чтение кода:</b> полностью — App, HUD, save, social, input, inventory, quests, audio, terrain, utils; выборочно — game.ts (жизненный цикл, конструктор, спавн, respawn, hurt, квесты, эффекты, диалоги).</li>
              <li><b className="text-ink">Headless-тесты:</b> {TESTS.length} проверки на Node 20 через esbuild-бандл, без WebGL и DOM.</li>
              <li><b className="text-ink">Ограничения:</b> без браузера не проверялись рендер, коллизии и физика вживую; такие пункты помечены «проверить».</li>
              <li><b className="text-ink">Оценка серьёзности:</b> критическое — потеря прогресса; высокое — блокирующая ошибка или софтлок; среднее — заметная ошибка или заметный дискомфорт; низкое — косметика и гигиена кода.</li>
            </ul>
            <h3 className="mt-8 text-lg font-extrabold">Рекомендации — не баги, но стоит сделать</h3>
            <ul className="mt-2 max-w-3xl list-disc space-y-2 pl-5 text-ink-2">
              <li>Версия схемы сейва и один модуль миграций: сейчас миграции разбросаны по конструктору Game.</li>
              <li>Headless-набор в CI: <span className="num rounded bg-paper-2 px-1">node tests/out.mjs</span> должен возвращать ненулевой код при провале.</li>
              <li>Разнести game.ts ({REPO.gameTsLines.toLocaleString("ru-RU")} строк): сохранения, диалоги и экономику — по отдельным модулям.</li>
              <li>Настройка «Тряска камеры» для чувствительных к ней игроков.</li>
              <li>Обработка возврата в вкладку: не накапливать аудио и таймеры за время отсутствия.</li>
            </ul>
            <div className="mt-6 flex flex-wrap gap-2 text-xs text-ink-3">
              {SEVERITIES.map((s) => <span key={s} className="rounded-full border border-line bg-white/70 px-2.5 py-0.5"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: `var(--color-${s})` }} />{SEV_LABEL[s]}: {sevCounts[s]}</span>)}
              <span className="rounded-full border border-line bg-white/70 px-2.5 py-0.5">Подтверждение: {(["test", "code", "manual"] as Verify[]).map((v) => VERIFY_LABEL[v]).join(" · ")}</span>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-line bg-paper">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-ink-3 md:px-8">
          <span>Отчёт составлен по коммиту {REPO.commit} репозитория {REPO.name}.</span>
          <a href="https://github.com/porter-prog/Sonic-game" target="_blank" rel="noreferrer" className="font-bold text-blue-deep hover:text-blue">Открыть репозиторий ↗</a>
        </div>
      </footer>

      {toast && (
        <div role="status" className="no-print fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-ink px-5 py-3 text-sm font-bold text-paper shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Report />
    </ErrorBoundary>
  );
}
