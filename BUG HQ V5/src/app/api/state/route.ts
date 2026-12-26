import { snapshot } from "@/server/store";

export const dynamic = "force-dynamic";

/** Вся база штаба одним JSON (удобно и агентам) */
export async function GET() {
  return Response.json(await snapshot());
}
