// Les fiches des stores : longueurs (App Store : mots-clés en octets), mots-clés déjà dans le nom ou le sous-titre, restes d'anciennes fonctions.
//   node mobile/fiches-stores/verifier.mjs
import { readdirSync, readFileSync } from 'node:fs'
const ici = new URL('.', import.meta.url)
const nu = s => s.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '')
let fautes = 0
const faute = m => { fautes++; console.log('  FAUTE ', m) }
for (const f of readdirSync(ici).filter(n => n.endsWith('.md') && n !== 'LISEZMOI.md').sort()) {
  const champs = [...readFileSync(new URL(f, ici), 'utf8').replace(/\r/g, '').matchAll(/^## (.+?) — (.+?) \((\d+)\)\n\n```\n([\s\S]*?)\n```/gm)]
  const de = (store, nom) => champs.find(c => c[1] === store && c[2].startsWith(nom))?.[4] ?? ''
  for (const [, store, nom, max, texte] of champs) {
    const n = nom.startsWith('Mots') ? Buffer.byteLength(texte) : [...texte].length
    if (n > Number(max)) faute(`${f} : ${store} — ${nom} : ${n} / ${max}`)
    if (/duel/i.test(texte)) faute(`${f} : ${nom} parle de duels, qui n’existent plus`)
  }
  const deja = new Set(nu(`${de('App Store', 'Nom')} ${de('App Store', 'Sous-titre')}`).split(/[^a-z]+/))
  const cles = de('App Store', 'Mots-clés').split(',')
  for (const k of cles) { if (deja.has(nu(k))) faute(`${f} : « ${k} » est déjà dans le nom ou le sous-titre`); if (k !== k.trim()) faute(`${f} : espace autour de « ${k} »`) }
  if (new Set(cles.map(nu)).size !== cles.length) faute(`${f} : mot-clé en double`)
  console.log(`${f} : nom ${[...de('App Store', 'Nom')].length}, sous-titre ${[...de('App Store', 'Sous-titre')].length}, promo ${[...de('App Store', 'Texte promo')].length}, description ${[...de('App Store', 'Description')].length}, mots-clés ${Buffer.byteLength(de('App Store', 'Mots-clés'))}`)
}
process.exit(fautes ? 1 : 0)
