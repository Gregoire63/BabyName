/**
 * Le rappel du matin (tasks/rappel, prevenirRetourDuJour) : qui a buté hier
 * sur le mur de la version gratuite apprend que ses prénoms du jour sont là.
 *  - Paul (un téléphone, la limite atteinte hier) : une notification, sans
 *    bruit, qui mène au tri de la liste, sans prénom ;
 *  - Alice (un téléphone, quelques swipes hier, pas le mur) : rien.
 * Le serveur est lancé avec essai-rappel.env (faux Expo sur 3197).
 */
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { lancer, onglet, compteur, BASE, entrerComme } from './navigateur.mjs'

const { ok, ko, dit } = compteur()
const messages = []
const expo = createServer(async (req, res) => {
  let corps = ''
  for await (const c of req) corps += c
  const lot = JSON.parse(corps || '[]')
  messages.push(...lot)
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ data: lot.map(() => ({ status: 'ok' })) }))
})
await new Promise(r => expo.listen(3197, '127.0.0.1', r))

const nav = await lancer()
const noms = JSON.parse(readFileSync(new URL('../public/data/catalogue.json', import.meta.url))).cols.l.slice(-400)
const api = (page, chemin, corps) => page.evaluate(async ([c, b]) => {
  const r = await fetch(c, b === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })
  return { status: r.status, j: await r.json().catch(() => null) }
}, [chemin, corps])

async function personne(qui) {
  const { page } = await onglet(nav)
  await page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
  await entrerComme(page, qui)
  await page.waitForSelector('.bento', { timeout: 20000 })
  const jeton = `ExponentPushToken[essai-${qui.toLowerCase()}-${Math.random().toString(36).slice(2, 10)}]`
  const r = await api(page, '/api/appareils', { jeton, plateforme: 'android' })
  if (r.status !== 200) throw new Error(`téléphone de ${qui} refusé (${r.status})`)
  const gid = (await api(page, '/api/groupes', { nom: `Liste de ${qui}` })).j.id
  return { page, jeton, gid }
}
const paul = await personne('Paul')
const alice = await personne('Alice')

async function voter(p, liste) {
  let n = 0
  for (const nom of liste) if ((await api(p.page, `/api/groupes/${p.gid}/vote`, { prenom: nom, valeur: 1 })).status === 200) n++
  return n
}
// Paul : tout son départ et tout son jour — le mur.
const reste = (await api(paul.page, `/api/groupes/${paul.gid}`)).j.quota.reste
await voter(paul, noms.slice(0, reste))
const q = (await api(paul.page, `/api/groupes/${paul.gid}`)).j.quota
dit(q.reste === 0, `Paul au mur (${JSON.stringify(q)})`)
// Alice : trois swipes, loin du mur.
await voter(alice, noms.slice(0, 3))

dit((await api(paul.page, '/api/dev/base', { action: 'hier' })).j?.ok, 'aujourd’hui devient hier')
const tache = await api(paul.page, '/_nitro/tasks/rappel')
console.log('   tâche :', JSON.stringify(tache.j))
await new Promise(r => setTimeout(r, 500))
const pour = j => messages.filter(m => m.to === j)
dit(pour(paul.jeton).length === 1, `Paul reçoit un rappel (${pour(paul.jeton).length})`)
const m = pour(paul.jeton)[0] ?? {}
dit(m.channelId === 'activite' && !m.sound, 'sans bruit (canal activite)')
dit(m.data?.chemin === `/g/${paul.gid}/swipe`, `qui mène au tri de sa liste (${m.data?.chemin})`)
dit(m.title === 'Liste de Paul' && /15 nouveaux prénoms/.test(m.body ?? ''), `titre = la liste, corps = le jour (${m.title} / ${m.body})`)
dit(!noms.slice(0, reste).some(n => (m.body ?? '').includes(n)), 'aucun prénom dans le message')
dit(pour(alice.jeton).length === 0, 'Alice, loin du mur hier : rien')

await nav.close(); expo.close()
console.log(`\n${ok.length} OK, ${ko.length} ECHEC`)
process.exit(ko.length ? 1 : 0)
