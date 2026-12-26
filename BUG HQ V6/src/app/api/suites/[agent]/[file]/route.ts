import fs from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ agent: string; file: string }> }) {
  const { agent, file } = await params;
  if (!/^agent-\d+$/.test(agent) || !/^[\w-]+(\.[\w-]+)+$/.test(file)) return new Response("not found", { status: 404 });
  try {
    const text = await fs.readFile(path.join(process.cwd(), "data", "suites", agent, file), "utf8");
    return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename="${file.replace(/\.txt$/, "")}"` } });
  } catch {
    return new Response("not found", { status: 404 });
  }
}
