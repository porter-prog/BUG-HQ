// Все JSON-файлы из src/data/packs/ подключаются автоматически: новый агент = новый файл.
import { validatePack } from "./io";
import type { Pack } from "./types";

const modules = import.meta.glob("../data/packs/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const suites = import.meta.glob("../data/suites/*/*.txt", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
const shots = import.meta.glob("../data/screenshots/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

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

/** URL скриншотов по имени файла (src/data/screenshots/). */
export const SHOT_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(shots).map(([path, url]) => [path.split("/").pop()!, url]),
);

/** Следующий свободный номер агента по пакетам (введённые заранее имена его не сдвигают). */
export const NEXT_AGENT_SLOT = Math.max(0, ...BUNDLED.map((p) => p.agent?.index ?? 0)) + 1;
