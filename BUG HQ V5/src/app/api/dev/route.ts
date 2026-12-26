import { ALL_MARKS } from "@/core/labels";
import type { DevOp } from "@/core/types";
import { runOps } from "@/server/store";

export const dynamic = "force-dynamic";

const TYPES = ["mark", "severity", "solution", "issueReview", "submitted", "alert", "comment", "deleteComment", "agent", "groupCreate", "groupAdd", "groupRemove", "groupRename", "groupDelete", "markExported", "undoExported"];

function valid(op: DevOp) {
  if (!op || !TYPES.includes(op.type)) return false;
  if (op.type === "mark") return ALL_MARKS.includes(op.mark);
  if (op.type === "severity") return op.value === null || [0, 1, 2, 3, 4].includes(op.value);
  if (op.type === "comment") return typeof op.text === "string" && op.text.trim().length > 0 && op.text.length < 5000;
  if (op.type === "groupCreate") return Array.isArray(op.members);
  if (op.type === "agent") return Number.isInteger(op.index) && op.index >= 1;
  return true;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { ops?: DevOp[] } | null;
  if (!body?.ops?.length || body.ops.length > 100 || !body.ops.every(valid)) return Response.json({ error: "неверная операция" }, { status: 400 });
  return Response.json(await runOps(body.ops));
}
