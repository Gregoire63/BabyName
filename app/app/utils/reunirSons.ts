/**
 * UNE LIGNE PAR SON, partout où l'on relit ses choix.
 *
 * Un oui à Elya vaut pour ses autres graphies (Élia, Hélya, Eliyah…) : le vote
 * les porte toutes. Le tri n'en montrait qu'une carte, mais « Communs », « Mes
 * choix » et « À revoir » les alignaient toutes : douze accords pour un seul
 * prénom. Ici on garde une ligne, et les autres graphies s'y comptent.
 *
 * L'ordre de la liste est tenu : la ligne prend la place de la première venue.
 * `prefere(a, b)` : a doit-il porter la ligne plutôt que b ?
 */
export function reunirSons<T extends { prenom: string }>(
  liste: T[], gpDe: (nom: string) => number | undefined, prefere: (a: T, b: T) => boolean
): { tete: T; memes: T[] }[] {
  const parSon = new Map<number | string, { tete: T; memes: T[] }>()
  for (const x of liste) {
    const cle = gpDe(x.prenom) ?? x.prenom
    const l = parSon.get(cle)
    if (!l) parSon.set(cle, { tete: x, memes: [] })
    else if (prefere(x, l.tete)) { l.memes.push(l.tete); l.tete = x }
    else l.memes.push(x)
  }
  return [...parSon.values()]
}
