export type Severity = "crit" | "high" | "med" | "low";
export type Category = "save" | "stability" | "ui" | "gameplay" | "audio" | "perf" | "code";
export type Verify = "test" | "code" | "manual";

export interface Bug {
  id: string;
  severity: Severity;
  category: Category;
  verify: Verify[];
  title: string;
  summary: string;
  files: string[];
  steps: string[];
  expected: string;
  actual: string;
  cause: string;
  before?: string;
  fix: string;
  after?: string;
  tests?: string[];
}

export interface TestResult {
  id: string;
  name: string;
  status: "PASS" | "FAIL" | "INFO";
  detail: string;
  bug?: string;
}

export const SEV_LABEL: Record<Severity, string> = { crit: "Критический", high: "Высокий", med: "Средний", low: "Низкий" };
export const CAT_LABEL: Record<Category, string> = {
  save: "Сейв и данные",
  stability: "Стабильность",
  ui: "Интерфейс",
  gameplay: "Геймплей и контент",
  audio: "Звук",
  perf: "Производительность",
  code: "Код",
};
export const VERIFY_LABEL: Record<Verify, string> = {
  test: "Подтверждено тестом",
  code: "Подтверждено по коду",
  manual: "Проверить в браузере",
};
export const SEVERITIES: Severity[] = ["crit", "high", "med", "low"];
export const CATEGORIES: Category[] = ["save", "stability", "ui", "gameplay", "audio", "perf", "code"];

export const REPO = {
  name: "porter-prog/Sonic-game",
  commit: "4272773",
  date: "24.12.2026",
  lines: 29010,
  gameTsLines: 8286,
  bundle: "1.42 MB (gzip 428 KB)",
};
