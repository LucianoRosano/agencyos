import { isTf } from "@agencyos/core/trading/candles";
import { instrumentsFor, listDrawings, listIndicatorTemplates, listLayouts, listWatchlists } from "@agencyos/modules/trading/queries";
import type { Drawing } from "@/components/trading/drawing-geometry";
import { TradingHeader } from "@/components/trading/header";
import { DEFAULT_LAYOUT, type IndicatorTemplate, type LayoutCfg, type SavedLayout } from "@/components/trading/layout-types";
import { tradingCtx } from "@/components/trading/server";
import { Terminal } from "@/components/trading/terminal";

export const metadata = { title: "Terminal de gráficos" };

export default async function TerminalPage({ searchParams }: { searchParams: Promise<{ k?: string; tf?: string }> }) {
  const ctx = await tradingCtx();
  const sp = await searchParams;
  const [instruments, layouts, lists, templates] = await Promise.all([instrumentsFor(ctx), listLayouts(ctx), listWatchlists(ctx), listIndicatorTemplates(ctx)]);
  const options = instruments.map((m) => ({
    key: m.key,
    label: m.label,
    kind: m.kind,
    group: m.group,
    provider: m.provider,
    tfs: m.tfs,
    hasVolume: m.hasVolume,
    hasRange: m.hasRange,
    hasBuyVolume: m.hasBuyVolume,
  }));
  const saved: SavedLayout[] = layouts.map((l) => ({ id: l.id, name: l.name, isDefault: l.isDefault, config: l.config as unknown as LayoutCfg }));
  const def = saved.find((l) => l.isDefault) ?? null;
  const asked = sp.k && options.some((o) => o.key === sp.k) ? sp.k : null;
  let initial = def ? { id: def.id, name: def.name, config: def.config } : { id: null, name: "Espacio sin guardar", config: DEFAULT_LAYOUT("binance:BTCUSDT") };
  if (asked) {
    const opt = options.find((o) => o.key === asked);
    const tf = sp.tf && isTf(sp.tf) && opt?.tfs.includes(sp.tf) ? sp.tf : opt?.tfs.includes("1D") ? "1D" : (opt?.tfs[0] ?? "1D");
    const first = initial.config.charts[0];
    initial = {
      ...initial,
      config: {
        ...initial.config,
        charts: [
          { ...(first ?? DEFAULT_LAYOUT(asked).charts[0]), instrument: asked, tf, compare: [] },
          ...initial.config.charts.slice(1),
        ] as LayoutCfg["charts"],
      },
    };
  }
  const firstKey = initial.config.charts[0]?.instrument ?? "binance:BTCUSDT";
  const drawings = (await listDrawings(ctx, firstKey)) as unknown as Drawing[];
  return (
    <div className="mx-auto max-w-[1600px]">
      <TradingHeader
        active="terminal"
        title="Terminal"
        description="Gráficos con datos reales y su procedencia a la vista. Las temporalidades dependen de la resolución que da cada fuente: no se inventan velas."
      />
      <Terminal
        options={options}
        initialLayout={initial}
        layouts={saved}
        watchlists={lists.map((l) => ({ id: l.id, name: l.name, items: l.items.map((i) => ({ instrument: i.instrument, note: i.note })) }))}
        templates={templates.map((t) => ({ id: t.id, name: t.name, indicators: t.indicators as unknown as IndicatorTemplate["indicators"] }))}
        initialDrawings={drawings}
      />
    </div>
  );
}
