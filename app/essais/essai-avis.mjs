/**
 * La note sur le store (useAvis, mobile/src/avis.ts) : après la fête d'un
 * accord, à partir du troisième, une fois par téléphone, et seulement dans une
 * app qui connaît le verbe (1.2.0). Jamais sur le site.
 */
import { lancer, onglet, ongletApp, compteur, BASE, entrerComme } from './navigateur.mjs'
const { ok, ko, dit } = compteur()
const erreurs = []
const pause = ms => new Promise(r => setTimeout(r, ms))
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
const alice = (await entrer(await onglet(nav), 'Alice')).page
const NOMS = ['Louise', 'Arthur', 'Jules', 'Adam', 'Rose', 'Gabriel']
/** Une liste neuve à deux, où Alice aime déjà NOMS ; Paul y dit oui, un par un. */
async function essai(paul, combien) {
  const gid = (await api(paul.page, '/api/groupes', { nom: 'Avis', filtres: {} })).j.id
  const code = (await api(paul.page, `/api/groupes/${gid}`)).j.groupe.code_invitation
  await api(alice, '/api/groupes/rejoindre', { code })
  for (const n of NOMS) await api(alice, `/api/groupes/${gid}/vote`, { prenom: n, valeur: 2 })
  const suite = []
  for (const n of NOMS.slice(0, combien)) {
    await paul.page.goto(`${BASE}/g/${gid}/swipe?prenom=${n}`, { waitUntil: 'networkidle' })
    await paul.page.getByRole('button', { name: `Oui à ${n}`, exact: true }).click({ timeout: 20000 })
    await paul.page.locator('.fete').waitFor({ timeout: 8000 })
    await pause(700)
    await paul.page.locator('.fete').getByRole('button', { name: 'Continuer à trier' }).click()
    await pause(1500)
    suite.push(paul.natif?.recus.filter(m => m.type === 'avis').length ?? 0)
  }
  return suite
}
const neuve = await entrer(await ongletApp(nav, 'ios', { version: '1.2.0' }), 'Paul')
const comptes = []
neuve.page.on('request', r => { if (/\/api\/compteurs$/.test(r.url())) comptes.push(JSON.parse(r.postData() || '{}').evenement) })
const s = await essai(neuve, 5)
dit(s.join() === '0,0,1,1,1', `demandée après le 3e accord, une seule fois (${s.join(', ')})`)
dit(comptes.filter(x => x === 'avis_demande').length === 1, 'comptée une fois, sans qui')
await neuve.ctx.close()
const vieille = await entrer(await ongletApp(nav, 'ios', { version: '1.1.0' }), 'Paul')
dit((await essai(vieille, 3)).at(-1) === 0, 'une app 1.1.0, qui ne connaît pas le verbe : rien')
dit(await vieille.page.evaluate(() => !localStorage.getItem('bn-avis-demande')), '… et l’occasion n’est pas perdue pour après sa mise à jour')
dit(erreurs.length === 0, `aucune erreur JS (${erreurs.length})`)
await nav.close()
console.log(`\n${ok.length} OK, ${ko.length} ECHEC`)
process.exit(ko.length ? 1 : 0)
