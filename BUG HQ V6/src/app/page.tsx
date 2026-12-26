import { Hq } from "@/components/Hq";
import { snapshot } from "@/server/store";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <Hq initial={await snapshot()} />;
}
