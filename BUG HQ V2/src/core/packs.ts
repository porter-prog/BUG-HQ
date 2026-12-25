// Все JSON-файлы из src/data/packs/ подключаются автоматически: новый агент = новый файл.
import { validatePack } from "./io";
import type { Pack } from "./types";

const modules = import.meta.glob("../data/packs/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const suites = import.meta.glob("../data/suites/*/*.txt", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;

export const BUNDLED: Pack[] = [];
export const BUNDLE_ERRORS: string[] = [];

for (const [path, data] of Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) {
  const errors = validatePack(data);
  if (errors.length) BUNDLE_ERRORS.push(`${path.split("/").pop()}: ${errors.slice(0, 3).join("; ")}`);
  else BUNDLED.push(data as Pack);
}

/** Тестовые скрипты агентов: для скачивания из отчёта. */
export const SUITES = Object.entries(suites).map(([path, source]) => {
  const [agent, file] = path.split("/").slice(-2);
  return { agent, file: file.replace(/\.txt$/, ""), source };
});
