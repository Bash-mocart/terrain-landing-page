const DOMAIN = ".terrain.realestate";

/** The agent a Host names: "bashir" for bashir.terrain.realestate. Null for
 *  the bare domain, www, deeper names and every other site. */
export function agentHandle(host: string | null) {
  const name = (host ?? "").split(":")[0].toLowerCase();
  if (!name.endsWith(DOMAIN)) return null;
  const sub = name.slice(0, -DOMAIN.length);
  return sub && sub !== "www" && !sub.includes(".") ? sub : null;
}
