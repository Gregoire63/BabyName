/**
 * Les deux parents jugent les mêmes prénoms, et on revient demain.
 *
 *  1. `melange` (server/utils/votes.ts) : ce que Paul a jugé et pas Alice,
 *     des oui ET des non (un pour deux), rien d'autre — ni valeur, ni nom, ni
 *     instant ; les graphies qui ont suivi n'y sont pas ; un prénom jugé en
 *     sort ; seul dans une liste, ou observatrice : rien ; pas membre : refusé.
 *  2. La pile d'Alice : une carte sur cinq vient de Paul jusqu'aux deux
 *     premiers matchs, puis une sur douze ; une sur trois, liste débloquée.
 *     Rien ne le dit. Un oui à l'un de ses oui fait un accord. Jamais deux fois la même.
 *  3. Le premier mur, dans l'app : « On vous prévient demain ? » s'ouvre à la
 *     place de l'offre. Le geste enregistre le téléphone. Une seule fois.
 *  4. Sur le site : pas de rappel, l'offre s'ouvre comme avant.
 */
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { lancer, onglet, ongletApp, compteur, BASE, entrerComme } from './navigateur.mjs'

if (!process.env.NUXT_PUSH_URL) { console.error('Lancer via relance.sh : essai-rencontre.env n’a pas été chargé.'); process.exit(2) }
const { ok, ko, dit } = compteur()
const erreurs = []
const pause = ms => new Promise(r => setTimeout(r, ms))
const expo = createServer(async (req, res) => { for await (const _ of req); res.setHeader('content-type', 'application/json'); res.end('{"data":[]}') })
await new Promise(r => expo.listen(3196, '127.0.0.1', r))

const cat = JSON.parse(readFileSync(new URL('../public/data/catalogue.json', import.meta.url))).cols
const nb = new Map(); for (const g of cat.gp) nb.set(g, (nb.get(g) ?? 0) + 1)
// (Assez loin pour que les goûts d'Alice ne les fassent pas remonter seuls.)
// Des prénoms seuls de leur son, loin de la tête du catalogue : sans le
// mélange, Alice ne les verrait pas dans ses premières cartes.
const loin = cat.l.filter((l, i) => i > 2000 && !cat.q[i] && nb.get(cat.gp[i]) === 1 && /^\p{L}+$/u.test(l)).slice(0, 120)
const nav = await lancer()
const api = (page, chemin, corps) => page.evaluate(async ([c, b]) => {
  const r = await fetch(c, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })
  return { status: r.status, j: await r.json().catch(() => null) }
}, [chemin, corps])
async function entrer(o, qui) {
  o.page.on('pageerror', e => { erreurs.push(`${qui} : ${e.message}`); console.log('   [err]', qui, e.message) })
  await o.page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
  await entrerComme(o.page, qui)
  await o.page.waitForSelector('.bento', { timeout: 30000 })
  return o
}
const paul = await entrer(await onglet(nav), 'Paul')
const alice = await entrer(await onglet(nav), 'Alice')

const gid = (await api(paul.page, '/api/groupes', { nom: 'Rencontre', filtres: {} })).j.id
const code = (await api(paul.page, `/api/groupes/${gid}`)).j.groupe.code_invitation
dit((await api(alice.page, `/api/groupes/${gid}/melange`)).status >= 400, 'pas encore membre : refusé')
const vote = (p, prenom, valeur, variantes = []) => api(p.page, `/api/groupes/${gid}/vote`, { prenom, valeur, variantes })
const oui = loin.slice(0, 20), non = loin.slice(20, 60)
for (const n of oui) await vote(paul, n, 2)
for (const n of non) await vote(paul, n, 0)
dit((await api(paul.page, `/api/groupes/${gid}/melange`)).j.prenoms.length === 0, 'seul dans sa liste : rien à mêler')
await api(alice.page, '/api/groupes/rejoindre', { code })
const m = (await api(alice.page, `/api/groupes/${gid}/melange`)).j
const dansOui = m.prenoms.filter(n => oui.includes(n)).length, dansNon = m.prenoms.filter(n => non.includes(n)).length
dit(dansOui === 20 && dansNon === 10 && m.prenoms.length === 30, `ses 20 oui, 10 de ses 40 non, rien d’autre (${dansOui}+${dansNon}/${m.prenoms.length})`)
dit(Object.keys(m).join() === 'prenoms' && m.prenoms.every(x => typeof x === 'string'), 'des prénoms nus : ni valeur, ni qui, ni quand')
dit(m.prenoms.slice(0, 20).some(n => non.includes(n)), 'oui et non sont mêlés, pas les oui d’abord')
const m2 = (await api(alice.page, `/api/groupes/${gid}/melange`)).j.prenoms
dit(JSON.stringify(m2) === JSON.stringify(m.prenoms), 'le même ordre d’un appel à l’autre')
await vote(paul, 'Chloé', 2, ['Cloé', 'Khloé'])
const m3 = (await api(alice.page, `/api/groupes/${gid}/melange`)).j.prenoms
dit(m3.includes('Chloé') && !m3.includes('Cloé'), 'une graphie qui a suivi n’est pas une carte de plus')
await vote(alice, 'Chloé', 1)
dit(!(await api(alice.page, `/api/groupes/${gid}/melange`)).j.prenoms.includes('Chloé'), 'jugé par moi : il en sort')
dit((await api(paul.page, `/api/groupes/${gid}/melange`)).j.prenoms.length === 0, 'Paul a tout jugé de ce qu’Alice a jugé : rien')

// --- 2. la pile d'Alice
await alice.page.goto(`${BASE}/g/${gid}/swipe`, { waitUntil: 'networkidle' })
const devant = p => p.locator('.carte.fiche:not(.derriere)')
await devant(alice.page).first().waitFor({ timeout: 30000 })
const vues = []; let fetes = 0, etiquette = ''
async function voir() {
  // Débloquée, la liste propose une pause toutes les 40 cartes : on continue.
  const encore = alice.page.locator('.vide button')
  if (await encore.count()) { await encore.first().click(); await pause(500) }
  await alice.page.waitForFunction(() => document.querySelectorAll('.carte.fiche:not(.derriere)').length === 1)
  const nom = (await devant(alice.page).locator('.nom').first().innerText()).trim()
  vues.push(nom)
  if (oui.includes(nom)) etiquette += await devant(alice.page).innerText()
  await alice.page.getByRole('button', { name: `${oui.includes(nom) ? 'Oui' : 'Non'} à ${nom}`, exact: true }).click()
  await pause(oui.includes(nom) ? 900 : 480)
  if (await alice.page.locator('.fete').count()) { fetes++; await alice.page.keyboard.press('Escape'); await pause(700) }
}
const dePaul = l => l.filter(n => oui.includes(n) || non.includes(n)).length
// Alice dit oui à chaque oui de Paul : jusqu'à deux matchs, une sur cinq.
while (fetes < 2 && vues.length < 40) await voir()
const avant = vues.length, nAvant = dePaul(vues)
for (let i = 0; i < 26; i++) await voir()
const nApres = dePaul(vues.slice(avant + 6))
console.log('   vues :', vues.map(n => oui.includes(n) ? `[${n}+]` : non.includes(n) ? `[${n}-]` : n).join(' '))
dit(fetes >= 2 && Math.abs(nAvant - avant / 5) <= 1, `jusqu’aux deux premiers matchs, une carte sur cinq vient de Paul (${nAvant}/${avant})`)
dit(nApres >= 1 && nApres <= 2, `ensuite une sur douze : les matchs ne s’épuisent pas d’un coup (${nApres}/20)`)
// La liste débloquée : une sur trois.
await api(alice.page, '/api/dev/base', { action: 'debloquer', groupe: gid })
await alice.page.goto(`${BASE}/g/${gid}/swipe`, { waitUntil: 'networkidle' })
await alice.page.locator('.carte.fiche, .vide button').first().waitFor({ timeout: 30000 })
const paye0 = vues.length
for (let i = 0; i < 15; i++) await voir()
const nPaye = dePaul(vues.slice(paye0))
// (ses goûts peuvent en faire remonter un ou deux de plus)
dit(nPaye >= 4 && nPaye <= 8, `débloquée : une sur trois (${nPaye}/15)`)
await api(alice.page, '/api/dev/base', { action: 'rebloquer', groupe: gid })
dit(new Set(vues).size === vues.length, 'jamais deux fois la même carte')
dit(!/Paul/.test(etiquette), 'rien sur la carte ne dit que Paul l’a jugée')
const accords = (await api(alice.page, `/api/groupes/${gid}/communs`)).j.map(c => c.prenom).filter(n => oui.includes(n))
dit(fetes > 0 && accords.length === vues.filter(n => oui.includes(n)).length, `chaque oui commun fait un accord (${accords.length}, ${fetes} fêtes)`)

// --- 3 et 4. le premier mur
async function auMur(o, qui) {
  const comptes = []
  o.page.on('request', r => { if (/\/api\/compteurs$/.test(r.url())) comptes.push(JSON.parse(r.postData() || '{}').evenement) })
  const q = (await api(o.page, `/api/groupes/${gid}`)).j.quota
  const reste = cat.l.filter((l, i) => i > 3000 && nb.get(cat.gp[i]) === 1 && /^\p{L}+$/u.test(l)).slice(qui === 'Alice' ? 0 : 400)
  for (const n of reste.slice(0, q.reste - 1)) await vote(o, n, 0)
  await o.page.goto(`${BASE}/g/${gid}/swipe`, { waitUntil: 'networkidle' })
  await devant(o.page).first().waitFor({ timeout: 30000 })
  await pause(900)
  await o.page.locator('.boutons .rond.non').click()
  await o.page.getByRole('heading', { name: 'C’est tout pour aujourd’hui' }).waitFor({ timeout: 8000 })
  await pause(1600)
  return comptes
}
const rappel = p => p.getByRole('heading', { name: 'On vous prévient demain ?' })
const tel = await entrer(await ongletApp(nav, 'android'), 'Alice')
const comptes = await auMur(tel, 'Alice')
dit(await rappel(tel.page).count() === 1 && comptes.includes('push_propose') && !comptes.includes('offre'),
  `au premier mur, l’app propose le rappel, pas l’offre (${comptes.join(', ')})`)
dit(!tel.natif.recus.some(x => x.type === 'push.demander'), 'le téléphone n’a encore rien demandé')
if (process.env.ESSAI_VUE) await tel.page.screenshot({ path: process.env.ESSAI_VUE })
await tel.page.getByRole('dialog').getByRole('button', { name: 'Me prévenir demain matin' }).click()
await rappel(tel.page).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
await pause(500)
dit(tel.natif.recus.some(x => x.type === 'push.demander') && comptes.includes('push_ok') && await rappel(tel.page).count() === 0,
  'le geste demande la permission, enregistre, et la feuille se ferme')
dit(/On vous prévient demain matin/.test(await tel.page.locator('.vide').first().innerText()), 'le mur le confirme')
await tel.page.evaluate(() => localStorage.removeItem('bn-push-pour'))
await tel.page.reload({ waitUntil: 'networkidle' }); await pause(1500)
dit(await rappel(tel.page).count() === 0, 'rouverte au mur, l’app ne repose pas la question')

const web = await auMur(paul, 'Paul')
dit(await rappel(paul.page).count() === 0 && web.includes('offre') && !web.includes('push_propose'), `sur le site, l’offre s’ouvre comme avant (${web.join(', ')})`)

dit(erreurs.length === 0, `aucune erreur JS (${erreurs.length})`)
await nav.close(); expo.close()
console.log(`\n${ok.length} OK, ${ko.length} ECHEC`)
process.exit(ko.length ? 1 : 0)
