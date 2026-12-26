import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// Защита штаба: сборка не проходит, если агент удалил/изменил чужие данные или сломал правила.
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD && !process.env.BUGHQ_CHECKED) {
    process.env.BUGHQ_CHECKED = "1";
    for (const script of ["scripts/check-data.ts", "scripts/selftest.ts"]) execFileSync(process.execPath, ["--no-warnings", script], { stdio: "inherit" });
  }
  return {};
}
