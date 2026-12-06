import { freedomNumber, monteCarlo, monthlyNeeded, normalizeArNumber, projectSavings, RETURN_SCENARIOS, yearsToTarget } from "@agencyos/core";
import { simulatorSeed } from "@agencyos/modules/market/queries";
import { BlockCard, Button, Card, Field, Input, PriceLine, Select } from "@agencyos/ui";
import { Calculator, Dices, Flag, PiggyBank, Table2 } from "lucide-react";
import { usd } from "@/components/invest/format";
import { InvestHeader } from "@/components/invest/invest-header";
import { investCtx, Stat } from "@/components/invest/server";
import { SimulatorSwitch } from "@/components/invest/simulator-switch";

export const metadata = { title: "Simulador · Inversiones" };

type SP = { ini?: string; men?: string; anos?: string; esc?: string; ret?: string; vol?: string; inf?: string; sube?: string; obj?: string; gasto?: string };

/** Número escrito como en Argentina («1.500», «7,5»); fuera de rango → el valor por defecto. */
function num(v: string | undefined, def: number, min: number, max: number) {
  if (v === undefined || v.trim() === "") return def;
  const n = Number(normalizeArNumber(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}
const opt = (v: string | undefined, min: number, max: number) => (v === undefined || v.trim() === "" ? null : num(v, 0, min, max) || null);
const show = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

export default async function SimuladorPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await investCtx();
  const sp = await searchParams;
  const seed = await simulatorSeed(ctx);
  const initial = num(sp.ini, Math.round(seed.valueUsd), 0, 1e9);
  const monthly = num(sp.men, seed.monthlyUsd > 0 ? Math.round(seed.monthlyUsd) : 200, 0, 1e7);
  const years = Math.round(num(sp.anos, 20, 1, 50));
  const scen = RETURN_SCENARIOS.find((s) => s.key === sp.esc) ?? (sp.esc === "propio" ? null : RETURN_SCENARIOS[1]);
  const annualReturn = scen ? scen.annualReturn : num(sp.ret, 7, -20, 60) / 100;
  const annualVol = scen ? scen.annualVol : num(sp.vol, 15, 0, 150) / 100;
  const inflation = num(sp.inf, 2.5, 0, 50) / 100;
  const raise = num(sp.sube, 0, 0, 50) / 100;
  const target = opt(sp.obj, 0, 1e10);
  const spend = opt(sp.gasto, 0, 1e7);

  const rows = projectSavings({ initial, monthly, years, annualReturn, inflation, raise });
  const last = rows.at(-1) ?? { contributed: initial, value: initial, gains: 0, real: initial, year: 0 };
  const mc = monteCarlo({ initial, monthly, years, annualReturn, annualVol, runs: 800, target: target ?? undefined });
  const mcLast = mc.rows.at(-1);
  const freedom = spend ? freedomNumber(spend) : null;
  const goal = target ?? freedom;
  const needed = goal ? monthlyNeeded({ target: goal, years, initial, annualReturn }) : null;
  const when = goal ? yearsToTarget({ target: goal, initial, monthly, annualReturn }) : null;
  const pctRet = (annualReturn * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 });
  const byScenario = RETURN_SCENARIOS.map((s) => ({
    ...s,
    value: projectSavings({ initial, monthly, years, annualReturn: s.annualReturn, inflation, raise }).at(-1)?.value ?? 0,
  }));
  const yearLabel = (y: number) => (y === 0 ? "Hoy" : `Año ${y}`);

  return (
    <div className="mx-auto max-w-6xl">
      <InvestHeader
        active="simulador"
        title="Simulador"
        description="Cuánto podés llegar a tener con interés compuesto, qué pasa en un mal y en un buen escenario, y cuánto ahorrar para llegar a tu meta. Todo en dólares."
      />
      <SimulatorSwitch active="futuro" />

      <Card className="mb-4 p-4 md:p-5">
        <form method="get" className="grid gap-4 md:grid-cols-3" aria-label="Datos de la simulación">
          <Field label="Arrancás con (US$)" name="ini" hint={seed.valueUsd > 0 ? `Tu cartera hoy: ${usd(seed.valueUsd)}` : undefined}>
            <Input id="ini" name="ini" inputMode="decimal" defaultValue={show(initial)} />
          </Field>
          <Field label="Aportás por mes (US$)" name="men" hint={seed.monthlyUsd > 0 ? `Tu promedio del último año: ${usd(seed.monthlyUsd)}` : undefined}>
            <Input id="men" name="men" inputMode="decimal" defaultValue={show(monthly)} />
          </Field>
          <Field label="Durante (años)" name="anos">
            <Input id="anos" name="anos" inputMode="numeric" defaultValue={String(years)} />
          </Field>
          <Field label="Cómo invertís" name="esc" hint={scen?.text ?? "Elegís vos el rendimiento y cuánto se mueve."}>
            <Select id="esc" name="esc" defaultValue={scen?.key ?? "propio"}>
              {RETURN_SCENARIOS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label} ({(s.annualReturn * 100).toLocaleString("es-AR")} % por año)
                </option>
              ))}
              <option value="propio">Lo defino yo</option>
            </Select>
          </Field>
          <Field label="Rendimiento anual propio (%)" name="ret" hint="Solo si elegís «Lo defino yo»">
            <Input id="ret" name="ret" inputMode="decimal" defaultValue={sp.ret ?? ""} placeholder="7" />
          </Field>
          <Field label="Volatilidad propia (%)" name="vol" hint="Cuánto se mueve en un año (el S&P 500 ≈ 15)">
            <Input id="vol" name="vol" inputMode="decimal" defaultValue={sp.vol ?? ""} placeholder="15" />
          </Field>
          <Field label="Inflación en dólares (% anual)" name="inf" hint="Para ver cuánto vale en plata de hoy">
            <Input id="inf" name="inf" inputMode="decimal" defaultValue={show(inflation * 100)} />
          </Field>
          <Field label="Subís el aporte cada año (%)" name="sube">
            <Input id="sube" name="sube" inputMode="decimal" defaultValue={show(raise * 100)} />
          </Field>
          <Field label="Tu meta (US$, opcional)" name="obj">
            <Input id="obj" name="obj" inputMode="decimal" defaultValue={target ? show(target) : ""} placeholder="100.000" />
          </Field>
          <Field label="Para vivir de rentas: gasto por mes (US$, opcional)" name="gasto" className="md:col-span-2">
            <Input id="gasto" name="gasto" inputMode="decimal" defaultValue={spend ? show(spend) : ""} placeholder="1.500" />
          </Field>
          <div className="flex items-end">
            <Button type="submit" className="w-full md:w-auto">
              <Calculator className="size-4" aria-hidden /> Calcular
            </Button>
          </div>
        </form>
      </Card>

      <div className="mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat title={`En ${years} años tendrías`} hint={`Con ${pctRet} % por año`}>
          {usd(last.value)}
        </Stat>
        <Stat title="Plata que pusiste">{usd(last.contributed)}</Stat>
        <Stat title="Ganancia por interés compuesto" hint={last.value > 0 ? `${Math.round((last.gains / last.value) * 100)} % del total` : undefined}>
          {usd(last.gains)}
        </Stat>
        <Stat title="En plata de hoy" hint={`Descontando ${show(inflation * 100)} % de inflación anual`}>
          {usd(last.real)}
        </Stat>
      </div>

      <BlockCard icon={<Dices />} title="Muchos futuros posibles" className="mb-4">
        <PriceLine
          points={mc.rows.map((r) => ({ day: yearLabel(r.year), value: r.p50 }))}
          lines={[
            { label: "Caso bueno (1 de cada 10 termina mejor)", color: "var(--success)", dashed: true, values: mc.rows.map((r) => r.p90) },
            { label: "Caso malo (1 de cada 10 termina peor)", color: "var(--danger)", dashed: true, values: mc.rows.map((r) => r.p10) },
            { label: "Plata puesta", color: "var(--text-muted)", values: rows.map((r) => r.contributed) },
          ]}
          format={(v) => usd(v)}
          mainLabel="Caso del medio"
          label={`Simulación de ${years} años: caso del medio ${usd(mcLast?.p50)}, malo ${usd(mcLast?.p10)}, bueno ${usd(mcLast?.p90)}`}
        />
        <p className="mt-3 text-[14px] leading-relaxed text-text-muted">
          Los mercados no suben en línea recta. Simulamos 800 caminos con años buenos y malos ({show(annualVol * 100)} % de volatilidad): en el del medio llegás
          a <strong className="text-text">{usd(mcLast?.p50)}</strong>; en uno malo, a {usd(mcLast?.p10)}; en uno bueno, a {usd(mcLast?.p90)}.
          {mc.probability !== null && target ? ` La chance de llegar a tu meta de ${usd(target)} es de ${Math.round(mc.probability * 100)} %.` : ""}
        </p>
      </BlockCard>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        {goal ? (
          <BlockCard icon={<Flag />} title={target ? `Tu meta: ${usd(target)}` : `Vivir de rentas: ${usd(freedom)}`}>
            <ul className="flex flex-col gap-3 text-[14px]">
              {freedom && !target ? (
                <li className="text-text-muted">
                  Con la regla del 4 % (sacar 4 % por año sin que se termine en 30 años o más), para gastar {usd(spend)} por mes necesitás {usd(freedom)}.
                </li>
              ) : null}
              <li className="flex items-baseline justify-between gap-3">
                <span>Llegás en</span>
                <span className="font-semibold">{when === null ? "Más de 60 años" : `${show(Math.round(when * 10) / 10)} años`}</span>
              </li>
              <li className="flex items-baseline justify-between gap-3">
                <span>Para llegar en {years} años, aportá por mes</span>
                <span className="font-semibold">{usd(needed)}</span>
              </li>
              {freedom && target ? (
                <li className="flex items-baseline justify-between gap-3">
                  <span>Para vivir de rentas ({usd(spend)} por mes)</span>
                  <span className="font-semibold">{usd(freedom)}</span>
                </li>
              ) : null}
            </ul>
          </BlockCard>
        ) : null}
        <BlockCard icon={<PiggyBank />} title="Según cómo invertís">
          <ul className="flex flex-col divide-y divide-border text-[14px]">
            {byScenario.map((s) => (
              <li key={s.key} className="flex items-baseline justify-between gap-3 py-2">
                <span>
                  <span className="font-medium">{s.label}</span>{" "}
                  <span className="text-[12px] text-text-muted">{(s.annualReturn * 100).toLocaleString("es-AR")} % por año</span>
                </span>
                <span className="font-mono tabular-nums">{usd(s.value)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] leading-relaxed text-text-muted">
            Referencias históricas largas, en dólares y antes de inflación. Lo que pasó no garantiza lo que viene.
          </p>
        </BlockCard>
      </div>

      <BlockCard icon={<Table2 />} title="Año por año">
        <ul className="flex flex-col divide-y divide-border text-[13px]">
          <li className="hidden grid-cols-4 gap-2 py-2 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted md:grid" aria-hidden>
            <span>Año</span>
            <span className="text-right">Pusiste</span>
            <span className="text-right">Tendrías</span>
            <span className="text-right">En plata de hoy</span>
          </li>
          {rows
            .filter((r) => r.year > 0 && (r.year <= 5 || r.year % 5 === 0 || r.year === years))
            .map((r) => (
              <li key={r.year} className="grid grid-cols-2 gap-x-2 gap-y-0.5 py-2 md:grid-cols-4">
                <span className="font-medium">Año {r.year}</span>
                <span className="text-right tabular-nums md:order-none">
                  <span className="text-text-muted md:hidden">Pusiste </span>
                  {usd(r.contributed)}
                </span>
                <span className="tabular-nums md:text-right">
                  <span className="text-text-muted md:hidden">Tendrías </span>
                  {usd(r.value)}
                </span>
                <span className="text-right tabular-nums">
                  <span className="text-text-muted md:hidden">Hoy </span>
                  {usd(r.real)}
                </span>
              </li>
            ))}
        </ul>
      </BlockCard>
      <p className="mt-6 text-[12px] leading-relaxed text-text-faint">
        Es una simulación con supuestos, no una promesa ni una recomendación: no incluye impuestos ni comisiones, y los rendimientos reales pueden ser muy
        distintos.
      </p>
    </div>
  );
}
