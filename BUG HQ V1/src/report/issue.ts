import type { Bug, TestResult } from "./types";
import { CAT_LABEL, REPO, SEV_LABEL, VERIFY_LABEL } from "./types";

const code = (src?: string, lang = "ts") => (src ? "```" + lang + "\n" + src + "\n```\n" : "");

export function bugToMarkdown(b: Bug): string {
  const sev = `[${SEV_LABEL[b.severity]}]`;
  const out: string[] = [];
  out.push(`## ${sev} ${b.title}`);
  out.push("");
  out.push(`**ID:** ${b.id} · **Категория:** ${CAT_LABEL[b.category]} · **Серьёзность:** ${SEV_LABEL[b.severity]} · **Подтверждение:** ${b.verify.map((v) => VERIFY_LABEL[v]).join(", ")}`);
  out.push("");
  out.push(b.summary);
  out.push("");
  out.push("**Где:** " + b.files.map((f) => "`" + f + "`").join(", "));
  out.push("");
  out.push("### Шаги воспроизведения");
  b.steps.forEach((s, i) => out.push(`${i + 1}. ${s}`));
  out.push("");
  out.push("**Ожидаемое поведение:** " + b.expected);
  out.push("");
  out.push("**Фактическое поведение:** " + b.actual);
  out.push("");
  out.push("### Причина");
  out.push("");
  out.push(b.cause);
  out.push("");
  out.push(code(b.before, "ts"));
  out.push("### Предлагаемое исправление");
  out.push("");
  out.push(b.fix);
  out.push("");
  out.push(code(b.after, b.id === "B-24" ? "css" : "ts"));
  if (b.tests?.length) out.push(`**Связанные проверки:** ${b.tests.map((t) => "`" + t + "`").join(", ")}`);
  out.push("");
  out.push(`_Автоматический QA-обзор репозитория ${REPO.name}, коммит ${REPO.commit}._`);
  return out.join("\n");
}

export function issueTitle(b: Bug): string {
  return `[Bug][${SEV_LABEL[b.severity]}] ${b.title}`;
}

export function allIssuesMarkdown(bugs: Bug[]): string {
  return bugs.map((b) => `<!-- ${b.id} : ${issueTitle(b)} -->\n${bugToMarkdown(b)}`).join("\n\n---\n\n");
}

function testsTable(tests: TestResult[]): string {
  const lines = ["| # | Проверка | Результат | Детали |", "|---|---|---|---|"];
  for (const t of tests) lines.push(`| ${t.id} | ${t.name} | ${t.status === "PASS" ? "✅ PASS" : t.status === "FAIL" ? "❌ FAIL" : "ℹ️ INFO"} | ${t.detail.replace(/\|/g, "\\|")} |`);
  return lines.join("\n");
}

export function fullReportMarkdown(bugs: Bug[], tests: TestResult[]): string {
  const fail = tests.filter((t) => t.status === "FAIL").length;
  const pass = tests.filter((t) => t.status === "PASS").length;
  const info = tests.filter((t) => t.status === "INFO").length;
  const bySev = (s: Bug["severity"]) => bugs.filter((b) => b.severity === s).length;
  const out: string[] = [];
  out.push(`# Total Bug Report — ${REPO.name}`);
  out.push("");
  out.push(`Коммит \`${REPO.commit}\` (${REPO.date}) · ${REPO.lines.toLocaleString("ru-RU")} строк, из них \`game.ts\` — ${REPO.gameTsLines.toLocaleString("ru-RU")}. Проверено: \`tsc --noEmit\` — 0 ошибок; \`npm run build\` — успешно (${REPO.bundle}); headless-набор из ${tests.length} проверок — ${pass} пройдено, ${fail} провалено, ${info} информационных.`);
  out.push("");
  out.push(`Багов: ${bugs.length} · Критических: ${bySev("crit")} · Высоких: ${bySev("high")} · Средних: ${bySev("med")} · Низких: ${bySev("low")}`);
  out.push("");
  out.push("## Содержание");
  out.push("");
  for (const b of bugs) out.push(`- ${b.id} [${SEV_LABEL[b.severity]}] ${b.title}`);
  out.push("");
  out.push("---");
  out.push("");
  out.push(allIssuesMarkdown(bugs));
  out.push("");
  out.push("## Результаты headless-проверок");
  out.push("");
  out.push("Запуск: `npx esbuild tests/qa.ts --bundle --platform=node --format=esm --outfile=tests/out.mjs && node tests/out.mjs` (файл `qa-suite.txt` из этого отчёта положить в `tests/qa.ts`).");
  out.push("");
  out.push(testsTable(tests));
  out.push("");
  return out.join("\n");
}

export function download(name: string, text: string, type = "text/markdown;charset=utf-8") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
