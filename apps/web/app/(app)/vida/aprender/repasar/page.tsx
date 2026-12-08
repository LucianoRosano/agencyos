import { todayAR } from "@agencyos/core";
import { dueQueue, parseOwnerKey } from "@agencyos/modules/life/learning";
import { PageHeader } from "@agencyos/ui";
import Link from "next/link";
import { ReviewSession } from "@/components/life/review-session";
import { LIFE_ACCENT, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Repasar" };

export default async function RepasarPage({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  const ctx = await lifeCtx();
  const sp = await searchParams;
  const owner = parseOwnerKey(sp.de);
  const queue = await dueQueue(ctx, owner);
  const backHref = owner ? (owner.courseId ? `/facultad/${owner.courseId}` : `/vida/aprender/${owner.skillId}`) : "/vida/aprender";
  const scope = owner && queue[0] ? queue[0].ownerTitle : null;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        eyebrow={
          <Link href={backHref} className="hover:text-text">
            {owner ? "← Volver" : "Vida · Aprender"}
          </Link>
        }
        title={scope ? `Repasar · ${scope}` : "Repasar"}
        description="Pensá la respuesta, mirala y decí cómo te fue: así se decide cuándo vuelve. Con el teclado: espacio para ver y 1 a 4 para responder."
        accent={LIFE_ACCENT}
      />
      <ReviewSession queue={queue} today={todayAR()} backHref={backHref} />
    </div>
  );
}
