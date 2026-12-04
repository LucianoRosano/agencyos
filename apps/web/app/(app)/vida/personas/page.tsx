import { formatDate, LP, label, todayAR } from "@agencyos/core";
import { listPeople, type PersonView } from "@agencyos/modules/life/queries";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Cake, Gift, PhoneCall, Users } from "lucide-react";
import { PersonActions } from "@/components/life/person-actions";
import { PersonSheet } from "@/components/life/person-form";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Personas" };

function birthdayText(p: PersonView) {
  const b = p.birthday;
  if (!b) return null;
  const when =
    b.inDays === 0 ? "¡Hoy es su cumpleaños!" : b.inDays === 1 ? "Cumple mañana" : `Cumple el ${formatDate(b.date).slice(0, 5)} (en ${b.inDays} días)`;
  return b.turning ? `${when} · ${b.turning} años` : when;
}

function contactText(p: PersonView) {
  if (p.contactIn === null) return null;
  if (!p.lastContactOn) return "Todavía no anotaste cuándo hablaron";
  if (p.contactIn < 0) return `Toca hablar: van ${(p.contactEveryDays ?? 0) - p.contactIn} días`;
  if (p.contactIn === 0) return "Toca hablar hoy";
  return `Hablaron el ${formatDate(p.lastContactOn)} · próxima en ${p.contactIn} días`;
}

function PersonCard({ p }: { p: PersonView }) {
  const bt = birthdayText(p);
  const ct = contactText(p);
  const soon = p.birthday && p.birthday.inDays <= 7;
  const due = p.contactIn !== null && p.contactIn <= 0;
  return (
    <Card className="flex flex-col gap-2.5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate text-[16px] font-semibold">{p.name}</h2>
          <span className="text-[12px] text-text-muted">{label(LP.personRelation, p.relation)}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {soon ? <Badge tone="accent">Cumpleaños</Badge> : null}
          {due ? <Badge tone="warning">Llamar</Badge> : null}
        </div>
      </div>
      {bt ? (
        <p className="flex items-center gap-2 text-[14px]">
          <Cake className="size-4 shrink-0 text-text-muted" aria-hidden />
          {bt}
        </p>
      ) : null}
      {ct ? (
        <p className={`flex items-center gap-2 text-[14px] ${due ? "text-warning" : ""}`}>
          <PhoneCall className="size-4 shrink-0 text-text-muted" aria-hidden />
          {ct}
        </p>
      ) : null}
      {p.giftIdeas ? (
        <p className="flex items-start gap-2 text-[13px] text-text-muted">
          <Gift className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="whitespace-pre-line">{p.giftIdeas}</span>
        </p>
      ) : null}
      {p.notesMd ? <p className="whitespace-pre-line text-[13px] text-text-muted">{p.notesMd}</p> : null}
      <PersonActions
        person={{
          id: p.id,
          name: p.name,
          relation: p.relation,
          birthDay: p.birthDay,
          birthMonth: p.birthMonth,
          birthYear: p.birthYear,
          contactEveryDays: p.contactEveryDays,
          phone: p.phone,
          email: p.email,
          giftIdeas: p.giftIdeas,
          notesMd: p.notesMd,
        }}
      />
    </Card>
  );
}

export default async function PersonasPage() {
  const ctx = await lifeCtx();
  const people = await listPeople(ctx, todayAR());
  const due = people.filter((p) => p.contactIn !== null && p.contactIn <= 0).sort((a, b) => (a.contactIn ?? 0) - (b.contactIn ?? 0));
  const bdays = people.filter((p) => p.birthday && p.birthday.inDays <= 30);
  const rest = people.filter((p) => !due.includes(p) && !bdays.includes(p));

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader
        active="personas"
        title="Personas"
        description={
          people.length
            ? `${people.length} ${people.length === 1 ? "persona" : "personas"}${bdays.length ? ` · ${bdays.length} cumpleaños este mes` : ""}${due.length ? ` · ${due.length} para llamar` : ""}.`
            : "Los que querés tener cerca: cumpleaños y cada cuánto hablar."
        }
        actions={<PersonSheet />}
      />
      {!people.length ? (
        <Card>
          <EmptyState
            icon={<Users />}
            title="Sumá a tu gente"
            description="Cargá su cumpleaños y cada cuánto querés hablar con cada uno. Te avisamos el día antes del cumpleaños y cuando hace mucho que no hablan."
            action={<PersonSheet />}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {due.length ? (
            <BlockCard icon={<PhoneCall />} title="Para llamar">
              <div className="grid gap-3 md:grid-cols-2">
                {due.map((p) => (
                  <PersonCard key={p.id} p={p} />
                ))}
              </div>
            </BlockCard>
          ) : null}
          {bdays.filter((p) => !due.includes(p)).length ? (
            <BlockCard icon={<Cake />} title="Cumpleaños de los próximos 30 días">
              <div className="grid gap-3 md:grid-cols-2">
                {bdays
                  .filter((p) => !due.includes(p))
                  .map((p) => (
                    <PersonCard key={p.id} p={p} />
                  ))}
              </div>
            </BlockCard>
          ) : null}
          {rest.length ? (
            <BlockCard icon={<Users />} title={due.length || bdays.length ? "El resto" : "Todos"}>
              <div className="grid gap-3 md:grid-cols-2">
                {rest.map((p) => (
                  <PersonCard key={p.id} p={p} />
                ))}
              </div>
            </BlockCard>
          ) : null}
        </div>
      )}
    </div>
  );
}
