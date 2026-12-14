/** A title as a plain lowercase ID; `fallback` is for titles without Latin letters or digits. */
export const slug = (title: string, fallback: string) =>
  title.normalize('NFKD').replace(/[\p{M}'’]/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 70).replace(/^-|-$/g, '') || fallback;

/** The first free ID: `name`, then `name-1`, `name-2`… Short enough for people to type. */
export function freeId(name: string, taken: (id: string) => boolean): string {
  let id = name;
  for (let number = 1; taken(id); number++) id = `${name}-${number}`;
  return id;
}
