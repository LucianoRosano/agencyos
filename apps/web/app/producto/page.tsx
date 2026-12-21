import { installBrand, PRODUCT_NAME } from "@agencyos/modules/shared/brand";
import { Button, Card } from "@agencyos/ui";
import {
  Brain,
  BriefcaseBusiness,
  Check,
  DoorOpen,
  FileSignature,
  FolderKanban,
  Globe,
  Minus,
  Printer,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { FAQ } from "@/components/help/help-content";
import { Logo } from "@/components/logo";
import { DemoForm } from "./demo-form";
import { productPageEnabled } from "./enabled";

export const metadata: Metadata = {
  title: `${PRODUCT_NAME} · El sistema para manejar tu agencia`,
  description:
    "Clientes, presupuestos que se aceptan en línea, proyectos, tareas, cobros y un portal para tus clientes. Con tu marca, en tu propio servidor y pensado para el celular.",
};

const FEATURES: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <BriefcaseBusiness />,
    title: "Clientes y ventas",
    text: "La ficha de cada cliente con sus contactos, charlas y oportunidades. Importás conversaciones de WhatsApp.",
  },
  {
    icon: <FileSignature />,
    title: "Presupuestos que se firman en línea",
    text: "PDF con tu marca y un enlace para que el cliente lo acepte y firme desde el celular. Queda la constancia.",
  },
  {
    icon: <FolderKanban />,
    title: "Proyectos y tareas",
    text: "Plantillas con etapas, el próximo paso de cada proyecto, bloqueos, entregas y horas.",
  },
  {
    icon: <Wallet />,
    title: "Cobros y finanzas",
    text: "Cuentas, movimientos, lo que te deben y lo que debés, abonos mensuales y suscripciones, en pesos y dólares.",
  },
  {
    icon: <DoorOpen />,
    title: "Un portal para tus clientes",
    text: "Cada cliente entra con su usuario y ve sus proyectos, presupuestos, entregas y archivos. Nada más.",
  },
  {
    icon: <Globe />,
    title: "Sitios, dominios y SEO",
    text: "Checklist de lanzamiento, avisos antes de que venza un dominio o un certificado y auditorías SEO.",
  },
  {
    icon: <Brain />,
    title: "Todo lo que sabés, a mano",
    text: "Notas enlazadas, documentos y un buscador al que le hacés preguntas y te muestra de dónde sacó la respuesta.",
  },
  {
    icon: <Sparkles />,
    title: "IA que propone y vos aprobás",
    text: "Agentes con tu propia cuenta de IA. Mandar algo a un cliente, mover plata o borrar siempre espera tu OK.",
  },
  {
    icon: <Printer />,
    title: "Informes para imprimir",
    text: "Ventas, gastos, tareas o agenda del período que elijas, en PDF, para vos o para tu contador.",
  },
  {
    icon: <Smartphone />,
    title: "En el celular, aunque no haya señal",
    text: "Se instala como una app. Sin conexión seguís capturando y se sincroniza cuando vuelve la señal.",
  },
];

const SAFETY = [
  "Verificación en dos pasos para todas las cuentas.",
  "Copia de seguridad cifrada todas las noches y exportación completa cuando quieras.",
  "Registro de quién hizo qué y cuándo, que no se puede borrar.",
  "Cada colaborador y cada cliente ve solo lo suyo.",
  "Lo borrado se recupera durante 30 días.",
];

const NOT_YET = [
  "No emite factura electrónica: registrás los cobros acá y facturás con tu sistema de siempre.",
  "Los emails salen solo si conectás un servicio de envío; mientras tanto, copiás el enlace y lo mandás por WhatsApp.",
  "La IA usa una cuenta de Anthropic tuya: sin esa clave no hay agentes (el resto funciona igual).",
  "No compra ni vende nada por vos: inversiones y trading son para ordenar, estudiar y practicar.",
  "Está en castellano y con formatos de Argentina (fechas, pesos y dólares).",
];

const STEPS = [
  { title: "Lo instalamos con tu marca", text: "En tu servidor y con tu dominio. Tus datos quedan tuyos." },
  { title: "Cargás tu negocio en dos minutos", text: "La bienvenida arma el menú según cómo trabajás: agencia, servicios o todo." },
  { title: "Sumás a tu equipo y tus clientes", text: "Cuando quieras, cada uno con su acceso y viendo solo lo suyo." },
];

const FAQ_KEYS = [
  "¿Qué ve mi cliente?",
  "¿Dónde están mis datos?",
  "¿Funciona en el celular?",
  "¿La IA hace cosas sola?",
  "¿Se pierde algo si apago una sección?",
];

/** Página pública del producto (vuelta 24). Apagada por defecto: se prende con PRODUCT_PAGE=1. Sin números inventados. */
export default async function ProductoPage() {
  if (!productPageEnabled()) notFound();
  const brand = await installBrand();
  const vendor = brand.name !== PRODUCT_NAME ? brand.name : null;
  const faq = FAQ.filter((f) => FAQ_KEYS.includes(f.q));
  return (
    <div className="min-h-dvh bg-bg text-text">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 md:px-8">
          <span className="flex min-w-0 items-center gap-3">
            <Logo />
            {vendor ? <span className="hidden truncate text-[13px] text-text-muted md:inline">por {vendor}</span> : null}
          </span>
          <nav aria-label="Secciones" className="flex items-center gap-1 md:gap-2">
            <a href="#que-hace" className="hidden min-h-11 items-center px-3 text-[14px] text-text-muted hover:text-text md:inline-flex">
              Qué hace
            </a>
            <a href="#como-funciona" className="hidden min-h-11 items-center px-3 text-[14px] text-text-muted hover:text-text md:inline-flex">
              Cómo funciona
            </a>
            <Link href="/login" className="inline-flex min-h-11 items-center px-3 text-[14px] text-text-muted hover:text-text">
              Entrar
            </Link>
            <Button asChild variant="primary" className="h-11">
              <a href="#demo">Pedir una demo</a>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-10 md:px-8 md:pt-20 md:pb-16">
          <p className="mb-3 text-[14px] font-medium text-text-muted">Para agencias, estudios y profesionales que trabajan por proyecto</p>
          <h1 className="max-w-3xl font-serif text-[36px] leading-[1.1] font-semibold md:text-[56px]">Todo tu negocio de servicios en un solo lugar</h1>
          <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-text-muted md:text-[19px]">
            Clientes, presupuestos que se aceptan en línea, proyectos, tareas, cobros y un portal para tus clientes. Con tu marca, en tu propio servidor y
            pensado primero para el celular.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild variant="primary" className="h-12 px-6 text-[15px]">
              <a href="#demo">Pedir una demo</a>
            </Button>
            <Button asChild variant="secondary" className="h-12 px-6 text-[15px]">
              <a href="#que-hace">Ver qué hace</a>
            </Button>
          </div>
          <ol className="mt-12 grid gap-3 md:grid-cols-3">
            {[
              "A la mañana abrís Hoy: qué vence, qué cobrar y por dónde seguir.",
              "Mandás un presupuesto por WhatsApp y el cliente lo firma desde el celular.",
              "Al aceptarlo, se crean el proyecto y los cobros pendientes.",
            ].map((t, i) => (
              <li key={t} className="flex gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 text-[15px]">
                <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft font-mono text-[13px] text-accent-text">
                  {i + 1}
                </span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </section>

        <section id="que-hace" aria-labelledby="h-que-hace" className="scroll-mt-20 border-t border-border bg-surface-2/40">
          <div className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-16">
            <h2 id="h-que-hace" className="font-serif text-[28px] font-semibold md:text-[36px]">
              Qué hace
            </h2>
            <p className="mt-2 max-w-2xl text-[16px] text-text-muted">Prendés solo las secciones que usás. Lo demás no estorba.</p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <Card key={f.title} className="flex flex-col gap-2 p-5">
                  <span aria-hidden className="text-accent-text [&>svg]:size-5">
                    {f.icon}
                  </span>
                  <h3 className="text-[16px] font-medium">{f.title}</h3>
                  <p className="text-[14px] leading-relaxed text-text-muted">{f.text}</p>
                </Card>
              ))}
            </div>
            <p className="mt-6 max-w-3xl text-[14px] text-text-muted">
              Y si querés, secciones personales que solo ve el dueño: inversiones, dólar y divisas, hábitos y metas, y facultad.
            </p>
          </div>
        </section>

        <section id="como-funciona" aria-labelledby="h-como" className="scroll-mt-20 border-t border-border">
          <div className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-16">
            <h2 id="h-como" className="font-serif text-[28px] font-semibold md:text-[36px]">
              Cómo funciona
            </h2>
            <ol className="mt-8 grid gap-3 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
                  <span className="font-mono text-[12px] text-text-muted">Paso {i + 1}</span>
                  <h3 className="mt-1 text-[16px] font-medium">{s.title}</h3>
                  <p className="mt-1 text-[14px] text-text-muted">{s.text}</p>
                </li>
              ))}
            </ol>
            <div className="mt-10 grid gap-6 md:grid-cols-2">
              <Card className="p-5">
                <h3 className="mb-3 flex items-center gap-2 text-[16px] font-medium">
                  <ShieldCheck className="size-5 text-success" aria-hidden /> Seguridad y tus datos
                </h3>
                <ul className="flex flex-col gap-2 text-[14px] text-text-muted">
                  {SAFETY.map((s) => (
                    <li key={s} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                      {s}
                    </li>
                  ))}
                </ul>
              </Card>
              <Card className="p-5">
                <h3 className="mb-3 text-[16px] font-medium">Lo que todavía no hace</h3>
                <ul className="flex flex-col gap-2 text-[14px] text-text-muted">
                  {NOT_YET.map((s) => (
                    <li key={s} className="flex gap-2">
                      <Minus className="mt-0.5 size-4 shrink-0 text-text-faint" aria-hidden />
                      {s}
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
        </section>

        <section aria-labelledby="h-preguntas" className="border-t border-border bg-surface-2/40">
          <div className="mx-auto max-w-3xl px-4 py-12 md:px-8 md:py-16">
            <h2 id="h-preguntas" className="font-serif text-[28px] font-semibold md:text-[36px]">
              Preguntas
            </h2>
            <div className="mt-6 divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
              {faq.map((f) => (
                <details key={f.q} className="p-4">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center text-[15px] font-medium">{f.q}</summary>
                  <p className="mt-1 text-[14px] text-text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="demo" aria-labelledby="h-demo" className="scroll-mt-20 border-t border-border">
          <div className="mx-auto max-w-3xl px-4 py-12 md:px-8 md:py-16">
            <h2 id="h-demo" className="font-serif text-[28px] font-semibold md:text-[36px]">
              Pedí una demo
            </h2>
            <p className="mt-2 mb-6 text-[16px] text-text-muted">
              Te lo mostramos con un caso parecido al tuyo, sin compromiso.
              {brand.email || brand.phone ? ` También podés escribir a ${[brand.email, brand.phone].filter(Boolean).join(" o ")}.` : ""}
            </p>
            <Card className="p-5 md:p-6">
              <DemoForm />
            </Card>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-[13px] text-text-muted md:px-8">
          <span>
            {PRODUCT_NAME}
            {vendor ? ` · por ${vendor}` : ""}
          </span>
          <span className="flex gap-4">
            <Link href="/legal/terminos" className="inline-flex min-h-11 items-center hover:text-text">
              Términos
            </Link>
            <Link href="/legal/privacidad" className="inline-flex min-h-11 items-center hover:text-text">
              Privacidad
            </Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
