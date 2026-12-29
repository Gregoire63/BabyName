/**
 * UN SON, UNE CARTE, UNE LIGNE.
 *
 *  1. Les groupes de la pile (`sons` du catalogue, pipeline/phonetique.py) :
 *     Sasha avec Sacha, Charly avec Charlie, Rayane avec Rayan ; mais pas
 *     Maëlle avec Maël, ni Marco avec Marceau. Le groupe des fiches publiques
 *     (`gp`) ne bouge pas. Le portage TypeScript dit la même chose.
 *  2. Un son jugé ne revient pas sous une autre orthographe, même jugé sans
 *     ses graphies (des filtres plus étroits). Un non à une graphie moins
 *     courante laisse une chance à la plus courante, une seule.
 *  3. L'exception : l'autre a jugé une autre graphie d'un son que j'aime.
 *  4. « Communs » : Elya et ses graphies, un accord ; l'ordre les garde toutes ;
 *     l'accueil compte pareil. « Mes choix » : une ligne ; s'y dédire vaut
 *     pour toutes.
 */
import { readFileSync } from 'node:fs'
import { lancer, onglet, compteur, BASE, entrerComme } from './navigateur.mjs'

const { ok, ko, dit } = compteur()
const erreurs = []
const pause = ms => new Promise(r => setTimeout(r, ms))
const doc = JSON.parse(readFileSync(new URL('../public/data/catalogue.json', import.meta.url)))
const rang = l => doc.cols.l.indexOf(l)
const pile = l => doc.sons[rang(l)] ?? doc.cols.gp[rang(l)]
for (const [a, b] of [['Sacha', 'Sasha'], ['Charlie', 'Charly'], ['Rayan', 'Rayane'], ['Noah', 'Noa'], ['Lucie', 'Lucy']]) {
  dit(pile(a) === pile(b) && doc.cols.gp[rang(a)] !== doc.cols.gp[rang(b)], `${a} et ${b} : une carte, et deux groupes de fiches comme avant`)
}
for (const [a, b] of [['Maël', 'Maëlle'], ['Marceau', 'Marco'], ['Valentin', 'Valentine'], ['Neyla', 'Nayla'], ['Harry', 'Arié']]) {
  dit(pile(a) !== pile(b), `${a} et ${b} : deux cartes`)
}

const nav = await lancer()
const api = (page, chemin, corps, method = 'POST') => page.evaluate(async ([c, b, m]) => {
  const r = await fetch(c, b === undefined ? {} : { method: m, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })
  return { status: r.status, j: await r.json().catch(() => null) }
}, [chemin, corps, method])
async function entrer(qui) {
  const { page } = await onglet(nav)
  page.on('pageerror', e => { erreurs.push(`${qui} : ${e.message}`); console.log('   [err]', qui, e.message) })
  await page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
  await entrerComme(page, qui)
  await page.waitForSelector('.bento', { timeout: 30000 })
  return page
}
const paul = await entrer('Paul'), alice = await entrer('Alice')
const gid = (await api(paul, '/api/groupes', { nom: 'Sons', filtres: {} })).j.id
const code = (await api(paul, `/api/groupes/${gid}`)).j.groupe.code_invitation
const vote = (p, prenom, valeur, variantes = []) => api(p, `/api/groupes/${gid}/vote`, { prenom, valeur, variantes })
/** Combien de cartes restent à Paul (la ligne sous le nom de la liste). */
async function possibles(page = paul) {
  await page.goto(`${BASE}/g/${gid}/swipe`, { waitUntil: 'networkidle' })
  await page.locator('.carte.fiche').first().waitFor({ timeout: 30000 })
  await pause(500)
  const t = await page.locator('.ecran .haut').first().innerText()
  return Number((t.match(/([\d\s\u202f\u00a0]+)possible/)?.[1] ?? '').replace(/\D/g, ''))
}

// --- 2
let n = await possibles()
dit(n > 3000, `Paul a ${n} cartes possibles`)
await vote(paul, 'Liam', 2)
let m = await possibles()
dit(m === n - 1, `un oui à Liam seul : Lyam et les autres ne reviennent pas (${n} → ${m})`)
n = m; await vote(paul, 'Evann', 0); m = await possibles()
dit(m === n, `un non à Evann : Evan, bien plus donné, a encore sa chance (${n} → ${m})`)
n = m; await vote(paul, 'Evan', 0); m = await possibles()
dit(m === n - 1, `un non à Evan : c’est fini pour ce son (${n} → ${m})`)
n = m; await vote(paul, 'Sacha', 0); m = await possibles()
dit(m === n - 1, `un non à Sacha : Sasha, mixte, ne revient pas (${n} → ${m})`)

// --- 3
await api(alice, '/api/groupes/rejoindre', { code })
await vote(alice, 'Lyam', 2)
n = m; m = await possibles()
dit(m === n + 1, `Alice aime Lyam, Paul aime Liam : le son repasse chez Paul, l’accord reste possible (${n} → ${m})`)
await vote(paul, 'Lyam', 2)

// --- 4
const autres = ['Élya', 'Elia', 'Hélya']
await vote(paul, 'Elya', 2, autres); await vote(alice, 'Elya', 2, autres)
const brut = (await api(paul, `/api/groupes/${gid}/communs`)).j.length
await paul.goto(`${BASE}/g/${gid}/classement`, { waitUntil: 'networkidle' })
const lignes = paul.locator('article.commun')
await lignes.first().waitFor({ timeout: 20000 }); await pause(400)
const textes = (await lignes.allInnerTexts()).map(x => x.replace(/\s+/g, ' '))
dit(brut === 5 && textes.length === 2, `${brut} graphies en commun, ${textes.length} accords à l’écran (${textes.join(' | ')})`)
dit(textes.some(x => /^Elya ?\+ 3 graphies/.test(x)), 'la ligne le dit : « Elya + 3 graphies »')
if (process.env.ESSAI_VUE) await paul.screenshot({ path: process.env.ESSAI_VUE })
const accueil = (await api(paul, '/api/groupes')).j.find(g => g.id === String(gid))
dit(accueil.nb_communs === 2, `l’accueil compte pareil (${accueil.nb_communs})`)
await paul.locator('.poignee').first().focus(); await paul.keyboard.press('ArrowDown'); await pause(1200)
dit((await api(paul, `/api/groupes/${gid}/communs`)).j.every(c => !c.nouveau), 'ranger garde toutes les graphies dans l’ordre : aucune ne redevient « nouveau »')
await paul.getByRole('tab', { name: /Mes choix/ }).click(); await pause(700)
const rangee = paul.locator('.rangee', { hasText: 'Elya' })
dit(await rangee.count() === 1 && /\+ 3 graphies/.test(await rangee.innerText()), '« Mes choix » : une ligne pour Elya')
await rangee.getByRole('button', { name: /Non/ }).first().click(); await pause(1200)
const reste = (await api(paul, `/api/groupes/${gid}/communs`)).j.map(c => c.prenom)
dit(reste.length === 1 && reste[0] === 'Lyam', `s’y dédire vaut pour toutes ses graphies (reste : ${reste.join(', ')})`)

dit(erreurs.length === 0, `aucune erreur JS (${erreurs.length})`)
await nav.close()
console.log(`\n${ok.length} OK, ${ko.length} ECHEC`)
process.exit(ko.length ? 1 : 0)
