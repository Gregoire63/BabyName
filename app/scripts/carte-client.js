// Carte des prénoms (page statique /prenoms/carte/). Source groupée par
// esbuild dans scripts/seo-plus.mjs : aucun script en ligne (CSP), aucune
// tuile ni police externe. d3 (ISC) pour la projection et le zoom.
import { geoConicConformal, geoMercator, geoPath } from 'd3-geo'
import { zoom, zoomIdentity } from 'd3-zoom'
import { select } from 'd3-selection'
import 'd3-transition'

const W = 1000, H = 940
const SEUIL = 2.3            // au-dela : departements
const ZMAX = 28
const DOM = ['01', '02', '03', '04', '06']
const NB_COULEURS = 10
const SEXES = ['f', 'g']
const MOT = { f: 'Filles', g: 'Garçons' }
const lent = !matchMedia('(prefers-reduced-motion: reduce)').matches

const app = document.getElementById('carte-app')
if (app) demarrer(app).catch(e => {
  const etat = app.querySelector('.carte-etat') || app.querySelector('.c-niveau')
  etat.textContent = 'La carte n’a pas pu se charger. Les tableaux plus bas donnent les mêmes chiffres.'
  console.error(e)
})

const nf = n => n.toLocaleString('fr-FR')
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')

async function demarrer(app) {
  const ds = app.dataset
  const [donnees, regions, dpts] = await Promise.all([ds.donnees, ds.regions, ds.departements]
    .map(u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json() })))
  let fiches = null
  fetch(ds.fiches).then(r => r.ok ? r.text() : '').then(t => { fiches = new Set(t.split('\n')); panneau() }).catch(() => {})
  // le top 10 d'une zone, toutes annees : un petit fichier, charge a la demande
  const details = new Map(), prets = new Map()
  const detail = z => {
    if (!details.has(z)) details.set(z, fetch(ds.detail + z + '.json').then(r => r.ok ? r.json() : null).catch(() => null)
      .then(d => { prets.set(z, d); return d }))
    return details.get(z)
  }

  const noms = donnees.noms
  const zones = donnees.zones
  const [AN0, AN1] = donnees.annees
  const cache = new Map()
  // a[an] = [[i, n, i, n, i, n] (filles), [...] (garcons)] : i = rang dans noms
  function top(code, an, s) {
    const cle = code + an + s
    if (cache.has(cle)) return cache.get(cle)
    const brut = zones[code]?.a?.[an]?.[s === 'f' ? 0 : 1]
    const v = []
    if (brut) { const x = brut; for (let i = 0; i < x.length; i += 2) v.push([noms[x[i]], x[i + 1]]) }
    cache.set(cle, v)
    return v
  }

  // --- etat (relu depuis l'adresse : une vue se partage)
  const h = new URLSearchParams(location.hash.slice(1))
  let an = Math.min(AN1, Math.max(AN0, +h.get('an') || AN1))
  let sexe = h.get('s') === 'g' ? 'g' : 'f'
  let choisie = zones[h.get('z')] ? h.get('z') : null
  let lecture = null
  let k = 1

  const metroR = regions.features.filter(f => !DOM.includes(f.properties.code))
  const metroD = dpts.features.filter(f => !DOM.includes(f.properties.region))
  const projection = geoConicConformal().parallels([44, 49]).rotate([-3, 0])
    .fitExtent([[16, 16], [W - 16, H - 16]], { type: 'FeatureCollection', features: metroR })
  const chemin = geoPath(projection)
  const centre = new Map()
  const boite = new Map()
  for (const f of [...metroR, ...metroD]) {
    const code = (f.properties.region ? 'd' : 'r') + f.properties.code
    f.properties.zone = code
    centre.set(code, pointInterieur(f))
    boite.set(code, chemin.bounds(f))
  }
  function pointInterieur(f) {
    // le centroide du plus grand morceau : la Bretagne ne pose pas son nom en mer
    if (f.geometry.type !== 'MultiPolygon') return chemin.centroid(f)
    let best = null, aire = -1
    for (const p of f.geometry.coordinates) {
      const g = { type: 'Feature', geometry: { type: 'Polygon', coordinates: p } }
      const a = chemin.area(g)
      if (a > aire) { aire = a; best = g }
    }
    return chemin.centroid(best)
  }

  // --- squelette
  app.querySelector('.carte-etat').remove()
  const svg = select(app.querySelector('.carte-svg'))
    .attr('viewBox', `0 0 ${W} ${H}`)
  const vue = svg.append('g')
  const gD = vue.append('g').attr('class', 'c-dpts')
  const gR = vue.append('g').attr('class', 'c-regs')
  const gS = vue.append('g').attr('class', 'c-contour').attr('aria-hidden', 'true')
  const gE = vue.append('g').attr('class', 'c-etiq').attr('aria-hidden', 'true')
  const grandeAnnee = svg.append('text').attr('class', 'c-an').attr('x', 28).attr('y', 92)

  const forme = (g, feats, cls) => g.selectAll('path').data(feats).join('path')
    .attr('class', cls).attr('d', chemin).attr('tabindex', 0).attr('role', 'button')
    .attr('aria-label', f => f.properties.nom)
    .on('click', (e, f) => { e.stopPropagation(); choisir(f.properties.zone, true) })
    .on('keydown', (e, f) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choisir(f.properties.zone, true) } })
    .on('pointerenter', (e, f) => bulle(e, f.properties.zone))
    .on('pointermove', (e, f) => bulle(e, f.properties.zone))
    .on('pointerleave', () => bulleCachee())
  const parZone = new Map([...metroR, ...metroD].map(f => [f.properties.zone, f]))
  const pD = forme(gD, metroD, 'c-z c-d')
  const pR = forme(gR, metroR, 'c-z c-r')
  const etiq = gE.selectAll('text').data([...metroR, ...metroD].map(f => f.properties.zone)).join('text')
    .attr('class', z => z[0] === 'r' ? 'c-e c-er' : 'c-e c-ed')
    .attr('x', z => centre.get(z)[0]).attr('y', z => centre.get(z)[1])
    .attr('text-anchor', 'middle').attr('dominant-baseline', 'central')

  // --- vague : chaque zone change de couleur avec un retard qui depend de sa place
  function vague(origine) {
    const D = !lent ? 0 : lecture ? 180 : 650
    const diag = Math.hypot(W, H)
    const t = ([x, y]) => origine === 'g' ? x / W : origine === 'd' ? 1 - x / W
      : Math.hypot(x - origine[0], y - origine[1]) / (diag * 0.6)
    const delai = z => { const ms = Math.round(Math.min(1, t(centre.get(z))) * D) + 'ms'; return `${ms},${ms},${ms}` }
    pR.style('transition-delay', f => delai(f.properties.zone))
    pD.style('transition-delay', f => delai(f.properties.zone))
    app.querySelectorAll('.c-dom path').forEach((p, i) => { const ms = Math.round(D * (origine === 'd' ? 4 - i : i) / 5) + 'ms'; p.style.transitionDelay = ms })
  }
  const centreVue = t => t.invert([W / 2, H / 2])

  // --- zoom
  const zoomeur = zoom().scaleExtent([1, ZMAX]).translateExtent([[-W * 0.1, -H * 0.1], [W * 1.1, H * 1.1]])
    .on('zoom', e => {
      vue.attr('transform', e.transform)
      const avant = k >= SEUIL
      k = e.transform.k
      if (avant !== (k >= SEUIL)) { vague(centreVue(e.transform)); peindre() }
      echelle()
    })
    // au doigt : un seul doigt fait defiler la page, deux zooment ; un toucher choisit
    .filter(e => (!e.ctrlKey || e.type === 'wheel') && !e.button && (e.type !== 'touchstart' || e.touches.length > 1))
  svg.call(zoomeur).on('dblclick.zoom', null).style('touch-action', 'pan-y')
  svg.on('click', () => { if (choisie) remonter() })

  function aller(code, duree) {
    const [[x0, y0], [x1, y1]] = boite.get(code)
    const marge = code[0] === 'r' ? 0.82 : 0.6
    let s = Math.min(ZMAX, marge / Math.max((x1 - x0) / W, (y1 - y0) / H))
    if (code[0] === 'r') s = Math.max(s, SEUIL + 0.05)
    const t = zoomIdentity.translate(W / 2, H / 2).scale(s).translate(-(x0 + x1) / 2, -(y0 + y1) / 2)
    svg.transition().duration(lent ? duree : 0).call(zoomeur.transform, t)
  }
  function recentrer() {
    svg.transition().duration(lent ? 1100 : 0).call(zoomeur.transform, zoomIdentity)
  }

  const estDom = c => c[0] === 'r' ? DOM.includes(c.slice(1)) : DOM.includes(zones[c]?.parent?.slice(1))
  function choisir(code, zoomer) {
    if (estDom(code)) {
      choisie = code; peindre(); panneau(); adresse(); return
    }
    if (zoomer && choisie === code && code[0] === 'd') return
    choisie = code
    if (zoomer) aller(code, code[0] === 'r' ? 1300 : 1100)
    peindre(); panneau(); adresse()
  }
  function remonter() {
    const p = choisie && zones[choisie]?.parent
    if (p && p !== 'FR' && !estDom(p)) { choisie = p; aller(p, 1100) } else { choisie = null; recentrer() }
    peindre(); panneau(); adresse()
  }

  // --- couleurs : le prenom en tete garde sa couleur d'une annee a l'autre
  const attribuees = new Map()
  function couleurs() {
    const compte = new Map()
    const vus = k >= SEUIL ? [...metroD.map(f => f.properties.zone), ...domZones()] : [...metroR.map(f => f.properties.zone), ...domZones()]
    for (const z of vus) { const t = top(z, an, sexe)[0]; if (t) compte.set(t[0], (compte.get(t[0]) || 0) + 1) }
    const ordre = [...compte.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0])
    const retenus = ordre.slice(0, NB_COULEURS)
    const prises = new Set()
    const res = new Map()
    for (const n of retenus) { const c = attribuees.get(n); if (c !== undefined && !prises.has(c)) { res.set(n, c); prises.add(c) } }
    for (const n of retenus) {
      if (res.has(n)) continue
      let c = 0; while (prises.has(c)) c++
      res.set(n, c); prises.add(c); attribuees.set(n, c)
    }
    return { res, ordre, compte }
  }
  const domZones = () => regions.features.filter(f => DOM.includes(f.properties.code)).map(f => 'r' + f.properties.code)

  let palette = new Map()
  function remplir(z) {
    const t = top(z, an, sexe)[0]
    if (!t) return 'var(--c-vide)'
    return palette.has(t[0]) ? `var(--c${palette.get(t[0])})` : 'var(--c-autre)'
  }

  function peindre() {
    const { res, ordre, compte } = couleurs()
    palette = res
    const prof = k >= SEUIL
    app.classList.toggle('c-prof', prof)
    const regionChoisie = choisie && (choisie[0] === 'r' ? choisie : zones[choisie]?.parent)
    pR.style('fill', f => remplir(f.properties.zone))
    pD.style('fill', f => remplir(f.properties.zone))
      .classed('c-hors', f => prof && regionChoisie && regionChoisie !== 'FR' && 'r' + f.properties.region !== regionChoisie)
    gS.selectAll('path').data(choisie && parZone.has(choisie) ? [parZone.get(choisie)] : [], f => f.properties.zone)
      .join(en => en.append('path').attr('class', 'c-trait').attr('d', chemin))
    etiq.each(function (z) {
      const [cx] = centre.get(z)
      select(this).selectAll('tspan')
        .data(['♀\uFE0E ' + (top(z, an, 'f')[0]?.[0] ?? '–'), '♂\uFE0E ' + (top(z, an, 'g')[0]?.[0] ?? '–')])
        .join('tspan').attr('x', cx).attr('dy', (d, i) => i ? '1.2em' : '-0.6em').text(d => d)
    })
    grandeAnnee.text(an)
    // legende
    const leg = app.querySelector('.c-legende')
    const autres = ordre.length - res.size
    leg.innerHTML = [...res.entries()].map(([n, c]) =>
      `<li><i style="background:var(--c${c})"></i>${esc(n)} <small>${compte.get(n)}</small></li>`).join('')
      + (autres > 0 ? `<li><i style="background:var(--c-autre)"></i>${autres} autre${autres > 1 ? 's' : ''}</li>` : '')
    leg.setAttribute('aria-label', `En tête par ${prof ? 'département' : 'région'}, ${MOT[sexe].toLowerCase()}, ${an}`)
    app.querySelector('.c-niveau').textContent = `Prénoms en tête par ${prof ? 'département' : 'région'} en ${an} · couleurs : ${MOT[sexe].toLowerCase()}`
    // outre-mer
    for (const b of app.querySelectorAll('.c-dom button')) {
      const z = b.dataset.zone
      b.querySelector('path').style.fill = remplir(z)
      b.querySelector('b').textContent = top(z, an, sexe)[0]?.[0] ?? '–'
      b.classList.toggle('c-sel', z === choisie)
    }
    echelle()
  }

  // tailles d'etiquettes constantes a l'ecran ; on n'affiche que celles qui tiennent
  // en pixels d'ecran : la carte fait 360 px de large sur un telephone, 700 sur un ecran
  function echelle() {
    const prof = k >= SEUIL
    const sc = (svg.node().getBoundingClientRect().width || W) / W
    etiq.each(function (z) {
      if ((z[0] === 'r') === prof) { this.style.display = 'none'; return }
      this.style.display = ''
      // le texte se reduit pour tenir dans la zone, sans jamais disparaitre
      const [[x0, y0], [x1, y1]] = boite.get(z)
      const w = (x1 - x0) * k * sc, h = (y1 - y0) * k * sc
      const n = 2 + Math.max((top(z, an, 'f')[0]?.[0] ?? '–').length, (top(z, an, 'g')[0]?.[0] ?? '–').length)
      const base = z[0] === 'r' ? 14 : 13
      const px = Math.max(6, Math.min(base, w * 0.92 / (n * 0.6), h * 0.85 / 2.4))
      this.setAttribute('font-size', px / (k * sc))
      this.setAttribute('stroke-width', 3 * px / base / (k * sc))
    })
  }
  addEventListener('resize', () => echelle())

  // --- bulle au survol (souris seulement)
  const bul = app.querySelector('.c-bulle')
  function bulle(e, z) {
    if (e.pointerType !== 'mouse') return
    const f = top(z, an, 'f')[0], g = top(z, an, 'g')[0]
    bul.innerHTML = `<b>${esc(zones[z].nom)}</b><br>${f ? esc(f[0]) : '–'} · ${g ? esc(g[0]) : '–'}`
    const r = app.querySelector('.c-scene').getBoundingClientRect()
    bul.style.transform = `translate(${Math.min(e.clientX - r.left + 14, r.width - 170)}px,${e.clientY - r.top + 14}px)`
    bul.hidden = false
  }
  const bulleCachee = () => { bul.hidden = true }

  // --- panneau
  const pan = app.querySelector('.c-panneau')
  function lien(n) {
    const s = slug(n)
    return fiches && fiches.has(s) ? `<a href="/prenom/${s}/">${esc(n)}</a>` : esc(n)
  }
  const cellule = (v, i) => v[2 * i] ? `<td>${lien(v[2 * i])}<small>${nf(v[2 * i + 1])}</small></td>` : '<td></td>'
  function tableau(d) {
    const f = d?.a?.[an]?.[0] ?? [], g = d?.a?.[an]?.[1] ?? []
    const n = Math.max(f.length, g.length) / 2
    if (!n) return '<p class="c-rien">Pas de chiffre publié pour cette année.</p>'
    const lignes = []
    for (let i = 0; i < n; i++) lignes.push(`<tr><td>${i + 1}</td>${cellule(f, i)}${cellule(g, i)}</tr>`)
    return `<table class="c-top"><thead><tr><th><span class="vh">Rang</span></th><th>♀\uFE0E Filles</th><th>♂\uFE0E Garçons</th></tr></thead><tbody>${lignes.join('')}</tbody></table>`
  }
  function panneau() {
    const z = choisie || 'FR'
    const fil = []
    for (let x = z; x; x = zones[x].parent) fil.unshift(x)
    pan.innerHTML = `<nav class="c-fil" aria-label="Niveau"${fil.length < 2 ? ' hidden' : ''}>${fil.map((x, i) => i < fil.length - 1
      ? `<button type="button" data-aller="${x}">${esc(zones[x].nom)}</button> ›` : `<span>${esc(zones[x].nom)}</span>`).join(' ')}</nav>
<h2>${esc(zones[z].nom)}</h2><p class="c-sous">Top 10 des naissances en ${an}</p>
${prets.has(z) ? tableau(prets.get(z)) : '<p class="c-rien">Chargement…</p>'}
${z === 'FR' ? '<p class="c-aide">Touchez une région pour zoomer, puis un département.</p>' : ''}`
    if (!prets.has(z)) detail(z).then(() => { if ((choisie || 'FR') === z) panneau() })
  }
  pan.addEventListener('click', e => {
    const x = e.target.closest('[data-aller]')?.dataset.aller
    if (!x) return
    if (x === 'FR') { choisie = null; recentrer(); peindre(); panneau(); adresse() } else choisir(x, true)
  })

  function adresse() {
    const p = new URLSearchParams({ an, s: sexe })
    if (choisie) p.set('z', choisie)
    history.replaceState(null, '', '#' + p)
  }

  // --- commandes
  const curseur = app.querySelector('.c-curseur')
  curseur.min = AN0; curseur.max = AN1; curseur.value = an
  const affAn = app.querySelector('.c-valeur')
  function annee(v) {
    if (v !== an) vague(v > an ? 'g' : 'd')
    an = v; curseur.value = v; affAn.textContent = v
    peindre(); panneau(); adresse()
  }
  curseur.addEventListener('input', () => { arreter(); annee(+curseur.value) })
  const lire = app.querySelector('.c-lire')
  function arreter() { if (lecture) { clearInterval(lecture); lecture = null; lire.setAttribute('aria-pressed', 'false'); lire.textContent = '▶ Lire' } }
  lire.addEventListener('click', () => {
    if (lecture) return arreter()
    if (an >= AN1) annee(AN0)
    lire.setAttribute('aria-pressed', 'true'); lire.textContent = '❚❚ Pause'
    lecture = setInterval(() => { if (an >= AN1) return arreter(); annee(an + 1) }, lent ? 260 : 600)
  })
  for (const b of app.querySelectorAll('.c-sexe button')) {
    b.addEventListener('click', () => {
      if (sexe !== b.dataset.s) vague(b.dataset.s === 'g' ? 'g' : 'd')
      sexe = b.dataset.s
      for (const x of app.querySelectorAll('.c-sexe button')) x.setAttribute('aria-pressed', String(x === b))
      peindre(); adresse()
    })
    b.setAttribute('aria-pressed', String(b.dataset.s === sexe))
  }
  app.querySelector('.c-recentrer').addEventListener('click', () => { choisie = null; recentrer(); peindre(); panneau(); adresse() })

  // outre-mer : de petites cartes a part, chacune a son echelle
  const dom = app.querySelector('.c-dom')
  for (const f of regions.features.filter(f => DOM.includes(f.properties.code))) {
    const z = 'r' + f.properties.code
    const p = geoMercator().fitExtent([[4, 4], [60, 44]], f)
    const b = document.createElement('button')
    b.type = 'button'; b.dataset.zone = z
    b.innerHTML = `<svg viewBox="0 0 64 48" aria-hidden="true"><path d="${geoPath(p)(f)}"/></svg><span>${esc(f.properties.nom)}</span><b></b>`
    b.addEventListener('click', () => choisir(z, false))
    dom.append(b)
  }

  affAn.textContent = an
  peindre(); panneau()
  if (choisie) {
    const z = choisie
    if (boite.has(z)) setTimeout(() => aller(z, 1500), 200)
  }
  app.classList.add('c-pret')
}
