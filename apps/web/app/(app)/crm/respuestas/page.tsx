import { L, label, REPLY_VARIABLES } from "@agencyos/core";
import { ensureQuickReplies, listQuickReplies } from "@agencyos/modules/crm/replies";
import { Badge, Card, EmptyState, PageHeader } from "@agencyos/ui";
import { MessageSquareText } from "lucide-react";
import { CrmNav } from "@/components/crm/crm-nav";
import { NewReplyButton, type QuickReplyRow, ReplyActions } from "@/components/crm/quick-replies";
import { CRM_ACCENT } from "@/components/crm/shared";
import { requireCtx } from "@/lib/session";

export const metadata = { title: "Respuestas rápidas" };

/** Texto con las variables resaltadas (para ver de un vistazo qué se completa solo). */
function Body({ text }: { text: string }) {
  const parts = text.split(/(\{\{\s*[\p{L}_][\p{L}\d_.]*\s*\}\})/u);
  let offset = 0;
  return (
    <p className="line-clamp-4 text-[13px] leading-relaxed whitespace-pre-line text-text-muted">
      {parts.map((p) => {
        const key = offset;
        offset += p.length;
        return p.startsWith("{{") ? (
          <span key={key} className="rounded bg-accent-soft px-1 font-mono text-[12px] text-accent-text">
            {p}
          </span>
        ) : (
          <span key={key}>{p}</span>
        );
      })}
    </p>
  );
}

export default async function QuickRepliesPage() {
  const ctx = await requireCtx();
  await ensureQuickReplies(ctx);
  const rows = await listQuickReplies(ctx);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="CRM"
        title="Respuestas rápidas"
        accent={CRM_ACCENT}
        description="Mensajes guardados para WhatsApp o email. Desde la ficha del cliente se completan solos con sus datos y quedan registrados en Conversaciones."
        actions={<NewReplyButton />}
      />
      <CrmNav active="respuestas" />
      {rows.length ? (
        <>
          <ul className="grid gap-3 md:grid-cols-2" data-testid="reply-list">
            {rows.map((r) => (
              <li key={r.id}>
                <Card className="flex h-full flex-col gap-3 p-4" data-testid="reply-item">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium text-text">{r.title}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-text-faint">
                        {r.useCount ? `usada ${r.useCount} ${r.useCount === 1 ? "vez" : "veces"}` : "sin usar todavía"}
                      </p>
                    </div>
                    <Badge>{label(L.replyChannel, r.channel)}</Badge>
                  </div>
                  <Body text={r.body} />
                  <div className="mt-auto flex justify-end">
                    <ReplyActions reply={{ id: r.id, title: r.title, body: r.body, channel: r.channel as QuickReplyRow["channel"], useCount: r.useCount }} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-[13px] text-text-muted">
            Variables:{" "}
            {REPLY_VARIABLES.map((v, i) => (
              <span key={v.key}>
                {i ? " · " : ""}
                <span className="font-mono text-[12px] text-text">{`{{${v.key}}}`}</span> {v.hint}
              </span>
            ))}
            .
          </p>
        </>
      ) : (
        <Card className="p-2">
          <EmptyState
            icon={<MessageSquareText />}
            title="Sin respuestas guardadas"
            description="Guardá los mensajes que mandás siempre (recordatorio de pago, pedido de material, aviso de entrega) y usalos desde la ficha del cliente."
            action={<NewReplyButton />}
          />
        </Card>
      )}
    </div>
  );
}
