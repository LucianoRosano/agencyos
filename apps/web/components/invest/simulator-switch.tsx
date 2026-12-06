import Link from "next/link";

/** Cambiar entre mirar el futuro (simulador) y probar carteras con el pasado. */
export function SimulatorSwitch({ active }: { active: "futuro" | "pasado" }) {
  const items = [
    { key: "futuro", href: "/inversiones/simulador", label: "Hacia adelante" },
    { key: "pasado", href: "/inversiones/simulador/carteras", label: "Probar carteras con el pasado" },
  ] as const;
  return (
    <nav aria-label="Tipo de simulación" className="mb-4 flex flex-wrap gap-2">
      {items.map((it) => (
        <Link
          key={it.key}
          href={it.href}
          aria-current={active === it.key ? "page" : undefined}
          className={
            active === it.key
              ? "inline-flex min-h-11 items-center rounded-full border border-accent bg-accent/10 px-4 text-[14px] font-medium text-text"
              : "inline-flex min-h-11 items-center rounded-full border border-border px-4 text-[14px] text-text-muted hover:bg-surface-2 hover:text-text"
          }
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
