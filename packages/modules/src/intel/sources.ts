import { createHash } from "node:crypto";
import { parseNewsRss } from "../invest/market-data";

/**
 * Canales de inteligencia (docs/20 §4): fuentes públicas y gratuitas, sin claves.
 * - Google Noticias (RSS de búsqueda, en castellano de Argentina)
 * - Hacker News (API de Algolia)
 * - arXiv (API Atom)
 * - GitHub (búsqueda pública de repositorios)
 * - CISA KEV (catálogo de vulnerabilidades explotadas, JSON oficial)
 * Todo lo que llega es DATO externo no confiable: se guarda y se muestra, nunca se ejecuta como instrucción.
 */
export const CHANNELS = [
  { key: "mundo", name: "Mundo", agent: "World Intelligence", description: "Geopolítica, economía mundial y cambios relevantes." },
  { key: "argentina", name: "Argentina", agent: "Argentina Intelligence", description: "Economía, regulaciones, impuestos, BCRA y mercado laboral." },
  { key: "tecnologia", name: "Tecnología", agent: "Tech Intelligence", description: "Innovaciones, productos y empresas tecnológicas." },
  { key: "ia", name: "IA", agent: "AI Intelligence · Tools Scout", description: "Modelos, papers, herramientas, servidores MCP y repositorios nuevos." },
  { key: "startups", name: "Startups", agent: "Startup Radar", description: "Startups, rondas y modelos de negocio." },
  { key: "mercados", name: "Tus temas", agent: "Market Research", description: "Lo que vos elegís seguir: industrias, competidores, productos." },
  {
    key: "ciber",
    name: "Ciberseguridad",
    agent: "Cyber Threat Intelligence",
    description: "Vulnerabilidades explotadas (CISA) cruzadas con tus sitios y alertas.",
  },
  {
    key: "importacion",
    name: "Importación",
    agent: "Import Intelligence",
    description: "Aduana, courier, aranceles, homologaciones y regulaciones argentinas.",
  },
] as const;
export type ChannelKey = (typeof CHANNELS)[number]["key"];
export const CHANNEL_KEYS = CHANNELS.map((c) => c.key) as ChannelKey[];
export const channelOf = (k: string) => CHANNELS.find((c) => c.key === k);

export type Feed =
  | { kind: "news"; query: string; lang?: "es" | "en" /** Antigüedad máxima en días (por defecto 7; 0 = sin límite). */; days?: number }
  | { kind: "wiki"; query: string; lang?: "es" | "en" }
  | { kind: "hn"; query?: string; front?: boolean }
  | { kind: "arxiv"; query: string }
  | { kind: "github"; query: string }
  | { kind: "kev" };

export const CHANNEL_FEEDS: Record<ChannelKey, Feed[]> = {
  mundo: [
    { kind: "news", query: "economía mundial" },
    { kind: "news", query: "geopolítica" },
  ],
  argentina: [
    { kind: "news", query: "economía argentina" },
    { kind: "news", query: "ARCA resolución general impuestos" },
    { kind: "news", query: "BCRA medidas" },
  ],
  tecnologia: [
    { kind: "hn", front: true },
    { kind: "news", query: "tecnología lanzamiento empresas" },
  ],
  ia: [
    { kind: "hn", query: "LLM OR Claude OR OpenAI OR Gemini OR agents" },
    { kind: "arxiv", query: "cat:cs.AI OR cat:cs.CL" },
    { kind: "github", query: "topic:mcp-server" },
    { kind: "news", query: "inteligencia artificial" },
  ],
  startups: [
    { kind: "news", query: "startup Argentina inversión ronda" },
    { kind: "news", query: "startups Latinoamérica" },
  ],
  mercados: [],
  ciber: [{ kind: "kev" }, { kind: "news", query: "vulnerabilidad crítica parche" }],
  importacion: [
    { kind: "news", query: "importación Argentina aduana" },
    { kind: "news", query: "courier importación Argentina régimen" },
    { kind: "news", query: "aranceles importación Argentina" },
  ],
};

export type RawItem = { title: string; url: string; publisher: string | null; publishedAt: Date | null; summary: string | null; meta?: Record<string, string> };

export type IntelFetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

const defaultFetch: IntelFetch = (url, init) =>
  fetch(url, { headers: { "user-agent": "AGENCYOS/1.0 (inteligencia)", ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(12_000) });

let fetcher: IntelFetch = defaultFetch;
/** Solo para tests: fuentes simuladas (null restaura las reales). */
export function setIntelFetch(f: IntelFetch | null) {
  fetcher = f ?? defaultFetch;
}
export const intelFetch: IntelFetch = (url, init) => fetcher(url, init);
export const intelDisabled = () => process.env.INTEL_FETCH_DISABLED === "1";

export const hashUrl = (u: string) => createHash("sha256").update(u.trim()).digest("hex").slice(0, 40);

async function getText(url: string, headers?: Record<string, string>) {
  const r = await intelFetch(url, { headers });
  if (!r.ok) throw new Error(`${new URL(url).hostname} respondió ${r.status}`);
  return r.text();
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

export async function fetchFeed(feed: Feed): Promise<RawItem[]> {
  switch (feed.kind) {
    case "news": {
      const loc = feed.lang === "en" ? "hl=en-US&gl=US&ceid=US:en" : "hl=es-419&gl=AR&ceid=AR:es-419";
      const days = feed.days ?? 7;
      const xml = await getText(`https://news.google.com/rss/search?q=${encodeURIComponent(days > 0 ? `${feed.query} when:${days}d` : feed.query)}&${loc}`);
      return parseNewsRss(xml)
        .slice(0, 20)
        .map((n) => ({ title: n.title, url: n.url, publisher: n.source, publishedAt: n.day ? new Date(`${n.day}T12:00:00-03:00`) : null, summary: null }));
    }
    case "hn": {
      const url = feed.front
        ? "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=20"
        : `https://hn.algolia.com/api/v1/search_by_date?tags=story&numericFilters=points>40&hitsPerPage=20&query=${encodeURIComponent(feed.query ?? "")}`;
      const data = JSON.parse(await getText(url)) as { hits: { objectID: string; title?: string; url?: string; created_at?: string; points?: number }[] };
      return data.hits
        .filter((h) => h.title)
        .map((h) => ({
          title: h.title as string,
          url: h.url && /^https?:\/\//.test(h.url) ? h.url : `https://news.ycombinator.com/item?id=${h.objectID}`,
          publisher: h.url ? safeHost(h.url) : "Hacker News",
          publishedAt: h.created_at ? new Date(h.created_at) : null,
          summary: h.points ? `${h.points} puntos en Hacker News` : null,
        }));
    }
    case "arxiv": {
      const xml = await getText(
        `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(feed.query)}&sortBy=submittedDate&sortOrder=descending&max_results=15`,
      );
      const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
      return entries.map((e) => {
        const get = (t: string) => decode(e.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] ?? "");
        const id = get("id");
        const pub = get("published");
        return { title: get("title"), url: id, publisher: "arXiv", publishedAt: pub ? new Date(pub) : null, summary: get("summary").slice(0, 400) || null };
      });
    }
    case "github": {
      const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
      const data = JSON.parse(
        await getText(
          `https://api.github.com/search/repositories?q=${encodeURIComponent(`${feed.query} created:>${since}`)}&sort=stars&order=desc&per_page=15`,
          {
            accept: "application/vnd.github+json",
          },
        ),
      ) as {
        items?: { full_name: string; html_url: string; description: string | null; stargazers_count: number; created_at: string; language: string | null }[];
      };
      return (data.items ?? []).map((r) => ({
        title: r.full_name,
        url: r.html_url,
        publisher: "GitHub",
        publishedAt: new Date(r.created_at),
        summary: [r.description, `${r.stargazers_count} estrellas`, r.language].filter(Boolean).join(" · ").slice(0, 400),
      }));
    }
    case "wiki": {
      const lang = feed.lang ?? "es";
      const data = JSON.parse(
        await getText(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=5&srsearch=${encodeURIComponent(feed.query)}`),
      ) as { query?: { search?: { title: string; snippet: string; timestamp?: string }[] } };
      return (data.query?.search ?? []).map((r) => ({
        title: r.title,
        url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}`,
        publisher: "Wikipedia",
        publishedAt: r.timestamp ? new Date(r.timestamp) : null,
        summary: decode(r.snippet.replace(/<[^>]+>/g, "")).slice(0, 400) || null,
      }));
    }
    case "kev": {
      const data = JSON.parse(await getText("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json")) as {
        vulnerabilities: {
          cveID: string;
          vendorProject: string;
          product: string;
          vulnerabilityName: string;
          dateAdded: string;
          shortDescription: string;
          requiredAction: string;
        }[];
      };
      const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
      return data.vulnerabilities
        .filter((v) => v.dateAdded >= since)
        .map((v) => ({
          title: `${v.cveID}: ${v.vulnerabilityName}`,
          url: `https://nvd.nist.gov/vuln/detail/${v.cveID}`,
          publisher: "CISA KEV",
          publishedAt: new Date(`${v.dateAdded}T12:00:00Z`),
          summary: `${v.vendorProject} · ${v.product}. ${v.shortDescription} Acción: ${v.requiredAction}`.slice(0, 600),
          meta: { vendor: v.vendorProject, product: v.product },
        }));
    }
  }
}

function safeHost(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

// ---------- Confiabilidad y relevancia ----------

const HIGH = [
  "reuters",
  "associated press",
  "ap news",
  "bloomberg",
  "financial times",
  "wall street journal",
  "the economist",
  "bbc",
  "el país",
  "cisa kev",
  "boletín oficial",
  "bcra",
  "indec",
  "argentina.gob.ar",
  "afip",
  "arca",
  "nature",
  "science",
];
const MEDIUM = [
  "la nación",
  "clarín",
  "ámbito",
  "el cronista",
  "infobae",
  "iprofesional",
  "perfil",
  "página/12",
  "la política online",
  "forbes",
  "cnn",
  "techcrunch",
  "the verge",
  "wired",
  "ars technica",
  "xataka",
  "github",
  "hacker news",
  "arxiv",
  "bleepingcomputer",
  "the record",
  "cnbc",
  "investing.com",
  "eleconomista",
  "el economista",
  "rionegro",
  "la voz",
  "los andes",
  "tn",
  "a24",
];

/** alta: agencias, organismos oficiales y medios de referencia · media: medios conocidos y comunidades técnicas · baja: el resto. */
export function reliabilityOf(publisher: string | null, url: string): { level: "alta" | "media" | "baja"; reason: string } {
  const p = (publisher ?? "").toLowerCase();
  const host = safeHost(url) ?? "";
  if (host.endsWith(".gob.ar") || host.endsWith(".gov") || HIGH.some((h) => p.includes(h)))
    return { level: "alta", reason: "Organismo oficial, agencia de noticias o medio de referencia" };
  if (host.endsWith(".edu") || host.endsWith(".edu.ar")) return { level: "alta", reason: "Institución académica" };
  if (MEDIUM.some((h) => p.includes(h) || host.includes(h.replace(/\s/g, "")))) {
    if (p.includes("arxiv")) return { level: "media", reason: "Paper sin revisión por pares (preprint)" };
    if (p.includes("github") || p.includes("hacker news")) return { level: "media", reason: "Comunidad técnica: verificá antes de usar" };
    return { level: "media", reason: "Medio conocido" };
  }
  return { level: "baja", reason: "Fuente sin verificar: contrastá con otra" };
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** 0–100: confiabilidad + tus temas + frescura + si te afecta. */
export function scoreItem(item: RawItem, keywords: string[], reliability: "alta" | "media" | "baja", affectsYou: boolean, now = new Date()) {
  const text = norm(`${item.title} ${item.summary ?? ""}`);
  const matched = keywords.filter((k) => k.trim().length >= 3 && text.includes(norm(k.trim())));
  const ageDays = item.publishedAt ? (now.getTime() - item.publishedAt.getTime()) / 86_400_000 : 30;
  const fresh = ageDays <= 1 ? 30 : ageDays <= 3 ? 20 : ageDays <= 7 ? 10 : 0;
  const rel = reliability === "alta" ? 30 : reliability === "media" ? 20 : 10;
  const score = Math.min(100, rel + fresh + Math.min(40, matched.length * 20) + (affectsYou ? 40 : 0));
  return { score, matched };
}
