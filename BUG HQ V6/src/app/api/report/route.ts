import { fullReport } from "@/core/issue";
import { snapshot } from "@/server/store";

export const dynamic = "force-dynamic";

/** Отчёт .md. ?download=1 — скачать файлом, без него — открыть текстом в браузере */
export async function GET(req: Request) {
  const snap = await snapshot();
  const download = new URL(req.url).searchParams.has("download");
  return new Response(fullReport({ ...snap.data, dev: snap.dev }), {
    headers: {
      "content-type": download ? "text/markdown; charset=utf-8" : "text/plain; charset=utf-8",
      ...(download ? { "content-disposition": 'attachment; filename="SONIC_BUG_REPORT.md"' } : {}),
    },
  });
}
