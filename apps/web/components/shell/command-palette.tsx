"use client";

import { dowName, formatDate, L, label, parseNaturalDate } from "@agencyos/core";
import { Command } from "cmdk";
import {
  CornerDownLeft,
  FilePlus2,
  FileUp,
  FolderPlus,
  History,
  Inbox,
  ListPlus,
  Map as MapIcon,
  MessageSquareText,
  Plus,
  Printer,
  Scale,
  Search,
  UserPlus,
  Wallet,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { quickTaskAction, searchAction } from "@/app/actions/shell";
import { ENTITY_DOT } from "@/lib/entity-colors";
import { agoText, type RecentItem, readRecent } from "@/lib/recent";
import { toast } from "@/lib/toast";
import { EXTRA_PAGES, mapMatches } from "./app-map";
import { navFor } from "./nav-config";
import { openCapture } from "./palette-trigger";

type Hit = Awaited<ReturnType<typeof searchAction>>[number];

export function CommandPalette({
  enabledModules,
  role,
  initialOpen = false,
  workspaceId = "",
}: {
  enabledModules: string[];
  role?: string;
  initialOpen?: boolean;
  workspaceId?: string;
}) {
  const limited = role === "member";
  const [open, setOpen] = useState(initialOpen);
  const [q, setQ] = useState("");
  const quick = parseNaturalDate(q);
  const quickLabel = quick.date ? `${dowName(quick.date)} ${formatDate(quick.date)}${quick.time ? ` ${quick.time}` : ""}` : "";
  const [hits, setHits] = useState<Hit[]>([]);
  const [, start] = useTransition();
  const router = useRouter();
  const seq = useRef(0);
  const [recent, setRecent] = useState<RecentItem[]>([]);

  useEffect(() => {
    if (open) setRecent(readRecent(workspaceId));
  }, [open, workspaceId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("ag:palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("ag:palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!q.trim()) {
      setHits([]);
      return;
    }
    const id = ++seq.current;
    const t = setTimeout(() => {
      start(async () => {
        const r = await searchAction(q);
        if (id === seq.current) setHits(r);
      });
    }, 120);
    return () => clearTimeout(t);
  }, [q]);

  function go(href: string) {
    setOpen(false);
    setQ("");
    router.push(href);
  }

  const has = (m: string) => enabledModules.includes(m);
  const creates = [
    { label: "Nueva tarea", href: "/tareas?nueva=1", icon: <ListPlus />, show: has("projects") },
    { label: "Nuevo proyecto (asistente)", href: "/proyectos/nuevo", icon: <FolderPlus />, show: has("projects") },
    { label: "Nuevo cliente", href: "/crm/clientes/nuevo", icon: <UserPlus />, show: has("crm") },
    { label: "Nuevo presupuesto", href: "/presupuestos/nuevo", icon: <FilePlus2 />, show: has("quotes") },
    { label: "Nueva nota", href: "/notas/nueva", icon: <FilePlus2 />, show: has("notes") },
    { label: "Subir documento al Cerebro (PDF, Word)", href: "/cerebro/documentos", icon: <FileUp />, show: has("brain") || has("notes") },
    { label: "Respuestas rápidas (WhatsApp y email)", href: "/crm/respuestas", icon: <MessageSquareText />, show: has("crm") },
    { label: "Registrar movimiento", href: "/finanzas/movimientos?nuevo=1", icon: <Wallet />, show: has("finance") },
    { label: "¿Conviene? Evaluar una venta, compra o negocio", href: "/conviene/nueva", icon: <Scale />, show: !limited && has("decide") },
    { label: "Imprimir un informe (PDF)", href: "/informes", icon: <Printer />, show: !limited && has("reports") },
  ].filter((c) => c.show);
  const nav = navFor(enabledModules, role);
  const extras = EXTRA_PAGES.filter(
    (p) => !limited || ["/notificaciones", "/configuracion", "/configuracion/notificaciones", "/foco", "/mapa", "/ayuda"].includes(p.href),
  );
  const term = q.trim();
  const pageHits = term
    ? [
        ...nav.filter((n) => mapMatches(term, n.label, n.key)).map((n) => ({ href: n.href, label: n.label, icon: n.icon })),
        ...extras.filter((p) => mapMatches(`${term}`, `${p.label} ${p.what}`)).map((p) => ({ href: p.href, label: p.label, icon: <MapIcon /> })),
      ].slice(0, 6)
    : [];
  const recentHits = term ? recent.filter((r) => mapMatches(term, r.title)).slice(0, 4) : recent.slice(0, 5);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Paleta de comandos">
      <button
        type="button"
        aria-label="Cerrar"
        data-state="open"
        className="ag-overlay absolute inset-0 bg-[var(--overlay)] backdrop-blur-[3px]"
        onClick={() => setOpen(false)}
      />
      <Command
        label="Paleta de comandos"
        shouldFilter={false}
        className="ag-palette absolute inset-x-0 top-0 flex h-dvh flex-col overflow-hidden border-border bg-surface md:inset-x-auto md:top-[12vh] md:left-1/2 md:h-auto md:max-h-[70vh] md:w-full md:max-w-2xl md:-translate-x-1/2 md:rounded-[var(--radius-card)] md:border md:shadow-[var(--shadow-pop)]"
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        <div className="flex items-center gap-3 border-b border-border px-4 pt-[max(0px,env(safe-area-inset-top))]">
          <Search className="size-5 text-text-muted" />
          <Command.Input
            autoFocus
            value={q}
            onValueChange={setQ}
            placeholder="Buscar clientes, proyectos, tareas, notas… o crear"
            className="h-14 flex-1 bg-transparent text-base text-text outline-none placeholder:text-text-faint"
          />
          <button type="button" className="text-[13px] text-text-muted md:hidden" onClick={() => setOpen(false)}>
            Cerrar
          </button>
        </div>
        <Command.List className="flex-1 overflow-y-auto p-2 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.04em] [&_[cmdk-group-heading]]:text-text-faint">
          {q.trim() && !limited ? (
            <Command.Group heading="Acciones">
              <Item
                icon={<Inbox />}
                onSelect={() => {
                  setOpen(false);
                  openCapture();
                  setTimeout(() => window.dispatchEvent(new CustomEvent("ag:capture-text", { detail: q })), 50);
                }}
              >
                Capturar «{q}» en la Bandeja
              </Item>
              {has("projects") ? (
                <Item
                  icon={<Plus />}
                  onSelect={async () => {
                    const r = await quickTaskAction(q);
                    if (r.ok) {
                      toast.success(quick.date ? `Tarea creada para ${quickLabel}` : "Tarea creada para hoy");
                      setOpen(false);
                      setQ("");
                      router.refresh();
                    } else toast.error(r.error.message);
                  }}
                >
                  {quick.date ? `Crear tarea «${quick.rest}» para ${quickLabel}` : `Crear tarea para hoy: «${q}»`}
                </Item>
              ) : null}
            </Command.Group>
          ) : null}
          {pageHits.length ? (
            <Command.Group heading="Ir a">
              {pageHits.map((p) => (
                <Item key={p.href} icon={p.icon} onSelect={() => go(p.href)}>
                  {p.label}
                </Item>
              ))}
            </Command.Group>
          ) : null}
          {recentHits.length ? (
            <Command.Group heading={term ? "Abiertas hace poco" : "Seguir donde estabas"}>
              {recentHits.map((r) => (
                <Item key={r.href} icon={<History />} onSelect={() => go(r.href)}>
                  <span className="truncate">{r.title}</span>
                  <span className="ml-auto shrink-0 font-mono text-[11px] text-text-faint">{agoText(r.at)}</span>
                </Item>
              ))}
            </Command.Group>
          ) : null}
          {hits.length ? (
            <Command.Group heading="Resultados">
              {hits.map((h) => (
                <Item
                  key={`${h.type}-${h.id}`}
                  onSelect={() => go(h.href)}
                  icon={<span className="size-2.5 rounded-full" style={{ background: ENTITY_DOT[h.type] ?? "var(--text-muted)" }} />}
                >
                  <span className="truncate">{h.title}</span>
                  <span className="ml-auto shrink-0 font-mono text-[11px] text-text-faint">{label(L.entityType, h.type).toLowerCase()}</span>
                </Item>
              ))}
            </Command.Group>
          ) : q.trim() && !pageHits.length && !recentHits.length ? (
            <p className="px-3 py-6 text-center text-[13px] text-text-muted">Sin resultados para «{q}».</p>
          ) : null}
          {!q.trim() ? (
            <>
              {limited ? null : (
                <Command.Group heading="Crear">
                  {creates.map((c) => (
                    <Item key={c.href} icon={c.icon} onSelect={() => go(c.href)}>
                      {c.label}
                    </Item>
                  ))}
                  <Item
                    icon={<Inbox />}
                    onSelect={() => {
                      setOpen(false);
                      openCapture();
                    }}
                  >
                    Capturar en la Bandeja <Kbd>C</Kbd>
                  </Item>
                </Command.Group>
              )}
              <Command.Group heading="Ir a">
                {nav.map((n) => (
                  <Item key={n.key} icon={n.icon} onSelect={() => go(n.href)}>
                    {n.label}
                  </Item>
                ))}
                <Item icon={<MapIcon />} onSelect={() => go("/mapa")}>
                  Mapa de AGENCYOS (dónde está cada cosa)
                </Item>
                <Item onSelect={() => go("/configuracion")}>Configuración</Item>
                {limited ? null : <Item onSelect={() => go("/papelera")}>Papelera</Item>}
              </Command.Group>
            </>
          ) : null}
        </Command.List>
        <div className="hidden items-center gap-4 border-t border-border px-4 py-2.5 font-mono text-[11px] text-text-faint md:flex">
          <span className="flex items-center gap-1">
            <CornerDownLeft className="size-3" /> abrir
          </span>
          <span>↑↓ moverse</span>
          <span>esc cerrar</span>
        </div>
      </Command>
    </div>
  );
}

function Item({ children, onSelect, icon }: { children: React.ReactNode; onSelect: () => void; icon?: React.ReactNode }) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-[14px] text-text data-[selected=true]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-text-muted"
    >
      {icon ? <span className="grid w-4 place-items-center">{icon}</span> : null}
      {children}
    </Command.Item>
  );
}

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="ml-auto rounded border border-border px-1.5 font-mono text-[11px] text-text-faint">{children}</kbd>
);
