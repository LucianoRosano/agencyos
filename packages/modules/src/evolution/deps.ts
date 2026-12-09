import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { DepItem } from "@agencyos/core/evolution";
import { schema } from "@agencyos/db";
import { desc } from "drizzle-orm";
import { getDb } from "../shared/db";

/**
 * Informe de dependencias: lee los package.json del monorepo, la versión instalada y su licencia (node_modules),
 * la última versión publicada y los avisos de seguridad del registro de npm (el mismo origen que usa `npm audit`).
 * No actualiza nada: solo informa. Corre en el worker (necesita el código y node_modules).
 */

const REGISTRY = "https://registry.npmjs.org";

export function repoRoot(start = process.cwd()): string | null {
  let d = start;
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(d, "pnpm-workspace.yaml"))) return d;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}

type Pkg = {
  name?: string;
  version?: string;
  license?: string | { type?: string };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};
const readJson = (p: string): Pkg | null => {
  try {
    return JSON.parse(readFileSync(p, "utf8")) as Pkg;
  } catch {
    return null;
  }
};

/** Dependencias declaradas (sin las internas `workspace:`), con en qué paquetes se usan y la versión instalada. */
export function declaredDependencies(root: string) {
  const dirs = [root];
  for (const group of ["apps", "packages"]) {
    const g = join(root, group);
    if (!existsSync(g)) continue;
    for (const d of readdirSync(g)) if (existsSync(join(g, d, "package.json"))) dirs.push(join(g, d));
  }
  const map = new Map<string, { usedBy: Set<string>; dev: boolean; installed: string | null; license: string | null }>();
  for (const dir of dirs) {
    const pkg = readJson(join(dir, "package.json"));
    if (!pkg) continue;
    const label = pkg.name ?? dir.slice(root.length + 1) ?? "raíz";
    for (const [deps, dev] of [
      [pkg.dependencies ?? {}, false],
      [pkg.devDependencies ?? {}, true],
    ] as const) {
      for (const [name, range] of Object.entries(deps)) {
        if (range.startsWith("workspace:")) continue;
        const cur = map.get(name) ?? { usedBy: new Set<string>(), dev: true, installed: null, license: null };
        cur.usedBy.add(label);
        cur.dev = cur.dev && dev;
        if (!cur.installed) {
          const inst = readJson(join(dir, "node_modules", name, "package.json")) ?? readJson(join(root, "node_modules", name, "package.json"));
          if (inst?.version) {
            cur.installed = inst.version;
            cur.license = typeof inst.license === "string" ? inst.license : (inst.license?.type ?? null);
          }
        }
        map.set(name, cur);
      }
    }
  }
  return [...map.entries()].map(([name, v]) => ({ name, usedBy: [...v.usedBy].sort(), dev: v.dev, installed: v.installed, license: v.license }));
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k] as T);
      }
    }),
  );
  return out;
}

const COPYLEFT = /(^|[^L])GPL|AGPL|SSPL|EUPL|OSL/i;

export async function buildDependencyReport(opts: { root?: string; fetchImpl?: typeof fetch } = {}) {
  const f = opts.fetchImpl ?? fetch;
  const root = opts.root ?? repoRoot();
  if (!root) throw new Error("No se encontró el repositorio (pnpm-workspace.yaml).");
  const deps = declaredDependencies(root);
  const errors: string[] = [];
  const meta = await pool(deps, 8, async (d) => {
    try {
      const r = await f(`${REGISTRY}/${d.name.replace("/", "%2F")}/${d.installed ?? "latest"}`, { signal: AbortSignal.timeout(15_000) });
      const latest = await f(`${REGISTRY}/${d.name.replace("/", "%2F")}/latest`, { signal: AbortSignal.timeout(15_000) });
      const a = r.ok ? ((await r.json()) as { deprecated?: string }) : null;
      const l = latest.ok ? ((await latest.json()) as { version?: string; deprecated?: string }) : null;
      return { deprecated: a?.deprecated ?? null, latest: l?.version ?? null };
    } catch (e) {
      errors.push(`${d.name}: ${e instanceof Error ? e.message : "error"}`);
      return { deprecated: null, latest: null };
    }
  });
  let vulns: Record<string, { title: string; severity: string; url?: string }[]> = {};
  try {
    const body: Record<string, string[]> = {};
    for (const d of deps) if (d.installed) body[d.name] = [d.installed];
    const r = await f(`${REGISTRY}/-/npm/v1/security/advisories/bulk`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (r.ok) vulns = (await r.json()) as typeof vulns;
    else errors.push(`Avisos de seguridad: HTTP ${r.status}`);
  } catch (e) {
    errors.push(`Avisos de seguridad: ${e instanceof Error ? e.message : "error"}`);
  }
  const items: (DepItem & { dev: boolean; licenseRisk: boolean })[] = deps.map((d, i) => ({
    name: d.name,
    installed: d.installed,
    latest: meta[i]?.latest ?? null,
    license: d.license,
    deprecated: meta[i]?.deprecated ?? null,
    vulns: (vulns[d.name] ?? []).map((v) => ({ severity: v.severity, title: v.title, url: v.url ?? null })),
    usedBy: d.usedBy,
    dev: d.dev,
    licenseRisk: !!d.license && COPYLEFT.test(d.license),
  }));
  const summary = {
    total: items.length,
    withVulns: items.filter((i) => i.vulns.length).length,
    critical: items.filter((i) => i.vulns.some((v) => v.severity === "critical" || v.severity === "high")).length,
    deprecated: items.filter((i) => i.deprecated).length,
    outdated: items.filter((i) => i.installed && i.latest && i.installed !== i.latest).length,
    licenseRisk: items.filter((i) => i.licenseRisk).length,
    notInstalled: items.filter((i) => !i.installed).length,
  };
  const [row] = await getDb()
    .insert(schema.dependencyReport)
    .values({ items: items as unknown as Record<string, unknown>[], summary, errors: errors.slice(0, 50) })
    .returning();
  return row;
}

export async function latestDependencyReport() {
  const [r] = await getDb().select().from(schema.dependencyReport).orderBy(desc(schema.dependencyReport.createdAt)).limit(1);
  return r ?? null;
}
