// Page « La communauté » : prénoms des personnes qui ont rejoint la communauté et accepté d'y apparaître.
import { json, listPrefix } from "../_lib/tribune.js";
export async function onRequestGet({ env }) {
  if (!env.VOTES) return json({ membres: [], total: 0 }, 200, { "Cache-Control": "public, max-age=60" });
  const tous = (await listPrefix(env, "cm:")).filter((x) => x && x.prenom).sort((a, b) => b.ts - a.ts);
  return json({ total: tous.length, membres: tous.slice(0, 120).map((x) => ({ prenom: x.prenom, ts: x.ts })) }, 200, { "Cache-Control": "public, max-age=60" });
}
