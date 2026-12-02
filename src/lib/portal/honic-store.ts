/**
 * Honic Company Store (honiccompanystore.com) product lookup for the titles "parts" card.
 * Source: the store's public sitemap (product URLs). Names come from the URL slug.
 * Server-only. Cached for 6 hours per server instance.
 */

export const HONIC_STORE_URL = "https://honiccompanystore.com";

export type StoreProduct = { name: string; url: string; tokens: string[] };

const SITEMAP_URL = `${HONIC_STORE_URL}/sitemap.xml`;
const TTL_MS = 6 * 60 * 60 * 1000;

let cache: { at: number; products: StoreProduct[] } | null = null;
let inflight: Promise<StoreProduct[]> | null = null;

const STOP = new Set([
  "the", "and", "for", "with", "of", "to", "in", "on", "a", "an", "or", "by", "pcs", "pc", "set", "kit", "diy", "new",
  "high", "quality", "module", "board", "mini", "smart", "original", "free", "shipping", "1pcs", "2pcs", "5pcs", "10pcs",
  "lot", "best", "use", "used", "your", "from", "main", "power", "supply", "system", "device", "unit",
]);

function tokens(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .replace(/esp-?32/g, "esp32")
        .replace(/esp-?8266/g, "esp8266")
        .replace(/sim-?800l?/g, "sim800l")
        .replace(/hc[-\s]?sr[-\s]?04/g, "hcsr04")
        .replace(/[^a-z0-9.]+/g, " ")
        .split(" ")
        .map((t) => t.replace(/^\.+|\.+$/g, ""))
        .filter((t) => t.length >= 2 && !STOP.has(t)),
    ),
  ];
}

/** "/products/585-dupont-jumper-wire-...-1005002000655439" → "Dupont jumper wire …" */
function nameFromUrl(url: string): string {
  const slug = decodeURIComponent(url.split("/products/")[1] ?? "")
    .replace(/^\d{1,5}-/, "")
    .replace(/-\d{9,}$/, "");
  const words = slug
    .replace(/[-_]+/g, " ")
    .replace(/\b(taobao|aliexpress|alibaba)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

async function loadProducts(): Promise<StoreProduct[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(SITEMAP_URL, { signal: controller.signal, headers: { "User-Agent": "HonicPortal/1.0" } });
    if (!res.ok) return [];
    const xml = await res.text();
    const seen = new Set<string>();
    const out: StoreProduct[] = [];
    for (const match of xml.matchAll(/<loc>([^<]*\/products\/[^<]+)<\/loc>/g)) {
      const url = match[1].trim().replace(/ /g, "%20");
      const name = nameFromUrl(match[1].trim());
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({ name: name.slice(0, 140), url, tokens: tokens(name) });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function honicStoreProducts(): Promise<StoreProduct[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.products;
  inflight ??= loadProducts().finally(() => {
    inflight = null;
  });
  const products = await inflight;
  if (products.length) cache = { at: Date.now(), products };
  return products.length ? products : (cache?.products ?? []);
}

/**
 * Best store product for a part name, or null.
 * Model numbers (esp32, sim800l, dht22, 7ah…) count most; plain words need two matches.
 */
export function matchStoreProduct(partName: string, products: StoreProduct[]): StoreProduct | null {
  const want = tokens(partName);
  if (!want.length || !products.length) return null;
  // "12v", "20w", "7ah", "5mm" are specs, not models: they only help when real words also match.
  const isSpec = (t: string) => /^\d+(\.\d+)?(v|w|a|ah|mah|mm|cm|m|kg|g|pcs|ch|channel|x\d+)?$/.test(t);
  const isModel = (t: string) => /\d/.test(t) && /[a-z]/.test(t) && !isSpec(t);
  let best: { p: StoreProduct; score: number } | null = null;
  for (const p of products) {
    let score = 0;
    let models = 0;
    let words = 0;
    for (const t of want) {
      if (!p.tokens.includes(t)) continue;
      if (isModel(t)) {
        score += 4;
        models += 1;
      } else if (isSpec(t)) {
        score += 0.5;
      } else {
        score += 1;
        words += 1;
      }
    }
    if (!(models >= 1 || words >= 2)) continue;
    // Prefer focused listings over long bundles with many unrelated words.
    score -= Math.min(1.5, p.tokens.length / 40);
    if (!best || score > best.score) best = { p, score };
  }
  return best && best.score >= 2 ? best.p : null;
}
