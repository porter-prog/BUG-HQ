import { importText, importedList } from "@/server/store";

export const dynamic = "force-dynamic";

/** Все импортированные через панель пакеты — чтобы сохранить их файлами в data/packs */
export async function GET() {
  return Response.json(await importedList());
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { text?: string; dryRun?: boolean } | null;
  if (!body?.text || body.text.length > 8_000_000) return Response.json({ ok: false, applied: false, errors: ["пустой или слишком большой ввод"], lines: [] }, { status: 400 });
  return Response.json(await importText(body.text, body.dryRun !== false));
}
