import type { Metadata } from "next";
import Link from "next/link";
import { LazyNavProgress } from "@/components/shell/nav-progress-lazy";
import { ctxBrand, getInstallBrand } from "@/lib/brand";
import { requirePortalCtx } from "@/lib/session";
import { PortalNav, PortalSignOut } from "./portal-ui";

export async function generateMetadata(): Promise<Metadata> {
  const b = await getInstallBrand();
  return { title: { default: `Portal · ${b.name}`, template: `%s · ${b.name}` }, robots: { index: false, follow: false } };
}

/** Portal de clientes (M15): misma identidad visual, con la marca del negocio. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const pc = await requirePortalCtx();
  const brand = ctxBrand(pc);
  return (
    <div className="bg-grid flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 md:px-6">
          <Link href="/portal" className="flex min-w-0 items-center gap-3" aria-label="Inicio del portal">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-border-strong font-semibold">
              {brand.initials}
            </span>
            <span className="hidden min-w-0 sm:block">
              <span className="block truncate text-[15px] font-medium leading-tight">{brand.name}</span>
              <span className="block font-mono text-[11px] uppercase tracking-[0.04em] text-text-faint">Portal de clientes</span>
            </span>
          </Link>
          <PortalNav />
          <span className="ml-auto hidden truncate text-[13px] text-text-muted md:block">{pc.user.name}</span>
          <PortalSignOut />
        </div>
      </header>
      <LazyNavProgress />
      <main id="contenido" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 md:px-6 md:pt-10">
        {children}
      </main>
      <footer className="border-t border-border py-6 text-center font-mono text-[11px] uppercase tracking-[0.04em] text-text-faint">
        {brand.tagline ? `${brand.name} · ${brand.tagline}` : brand.name}
      </footer>
    </div>
  );
}
