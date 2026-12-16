export type Target = { competitor_name: string; url: string; page_type: string };
export type Card = Target & {
  category: string; severity: number; headline: string; what_changed: string;
  why_it_matters: string; recommended_action: string; diff_lines?: string[];
};

const endpoint = process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL;
export const isLive = Boolean(endpoint);

export async function scan(target: Target, simulate: (t: Target) => Card) {
  if (!endpoint) return { card: simulate(target), source: "simulated" as const };
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const json = await res.json();
    const data = Array.isArray(json) ? json[0] : json;
    if (!data?.headline) throw new Error("Incomplete response");
    const card: Card = { ...data, ...target, severity: Number(data.severity) };
    return { card, source: "live" as const };
  } catch {
    return { card: simulate(target), source: "fallback" as const };
  }
}
