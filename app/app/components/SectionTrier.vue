<script setup lang="ts">
import { prixLocal } from '~/utils/offre'
import { filtrer, filtresParDefaut, premiers, trouverPrenom, sansAccent, type Prenom }
  from '~/composables/useCatalogue'
import { useGroupeCourant } from '~/composables/etatGroupe'
import { nombre, t } from '~/composables/useLangue'

const props = defineProps<{ actif: boolean }>()
const g = useGroupeCourant()
const route = useRoute()

/**
 * Deux quotas, et ils ne disent pas la meme chose.
 *
 * Celui du SERVEUR separe le gratuit du payant : il est en base, il compte les
 * gestes, et on ne le contourne pas en vidant son cache. Voir
 * server/utils/quota.ts.
 *
 * Celui d'ICI est de l'hygiene : apres quarante prenoms d'affilee on juge mal.
 * Il ne s'applique donc qu'aux listes debloquees — pour les autres, le mur du
 * serveur fait deja le travail, et deux murs valent moins qu'un.
 */
// L'etat du groupe donne le quota au chargement ; chaque vote en renvoie la
// version a jour. On garde donc l'objet ENTIER et vivant : n'en recopier que
// le reste laissait l'ecran de blocage lire un reste_jour perime et annoncer
// « c'est tout pour ce mois-ci » a quelqu'un qui avait juste fini sa journee.
const quotaVif = ref<any>(null)
watch(() => g.etat.value?.quota, (q) => { if (q) quotaVif.value = q }, { immediate: true })
const quotaServeur = computed<any>(() => quotaVif.value)
const paye = computed(() => !!quotaServeur.value?.paye)
const reste = computed<number | null>(() =>
  !quotaVif.value || quotaVif.value.paye ? null : quotaVif.value.reste)
// L'hygiene est une constante du produit, pas un reglage de liste : la
// colonne quota_swipe_jour ne dit plus que la limite de la version gratuite,
// et elle ne veut rien dire sur une liste debloquee. Les confondre faisait
// tomber le mur d'hygiene au 20e swipe sur une liste payee.
const HYGIENE = 40
/**
 * Le squelette n'apparait qu'au bout d'un court delai. Mesure : a la deuxieme
 * ouverture d'une liste le catalogue est deja en memoire et la premiere carte
 * arrive en ~136 ms — le squelette ne s'affichait que 50 ms, le temps de
 * clignoter. Un squelette qui clignote est pire que pas de squelette.
 */
const attente = ref(false)
let minuteur: any = null
watch(() => g.pret.value, (pret) => {
  clearTimeout(minuteur)
  if (pret) { attente.value = false; return }
  minuteur = setTimeout(() => { attente.value = true }, 140)
}, { immediate: true })
onUnmounted(() => clearTimeout(minuteur))

// Le bonus vivait dans un ref nu : il repartait a zero a chaque rechargement
// et le quota se refermait aussitot. Il est du meme jour que le compteur, il
// se garde au meme endroit.
const PAS_BONUS = 40
const bonus = ref(0)
const faits = ref(0)
const retour = ref<{ prenom: string; qui: string[] } | null>(null)
const familleAEcarter = ref<Prenom[] | null>(null)
const rechercheOuverte = ref(false)
/** La carte dont on regarde les autres graphies (feuille à onglets). */
const graphiesDe = ref<Prenom | null>(null)
/** La carte dont on lit la tempête (l'icône d'orage, voir utils/tempetes). */
const tempeteDe = ref<Prenom | null>(null)
/** Des filtres differents de ceux d'origine ? (La recherche n'en est plus un.) */
const filtresActifs = computed(() => {
  const { recherche: _r, ...f } = g.filtres.value
  const { recherche: _d, ...d } = filtresParDefaut()
  return JSON.stringify(f) !== JSON.stringify(d)
})
const boiteFamille = ref<HTMLElement>()
useDialogue(boiteFamille, () => { familleAEcarter.value = null })
const cleJour = `pr_${g.gid}_${new Date().toISOString().slice(0, 10)}`

/** Ce que les filtres laissent passer. Ne change que quand ON CHANGE LES
 *  FILTRES : un vote n'a pas a repasser les 19 608 prenoms au crible. */
const passentLesFiltres = computed(() =>
  g.pret.value ? filtrer(g.catalogue.value, g.filtres.value) : [])

/** La graphie la plus donnée de chaque son (le catalogue est trié ainsi). */
const parSonTete = computed(() => {
  const m = new Map<number, string>()
  for (const p of g.catalogue.value) if (!m.has(p.gp)) m.set(p.gp, p.l)
  return m
})

/**
 * UN SON JUGÉ NE REVIENT PAS sous une autre orthographe.
 *
 * Le vote emporte les graphies que les filtres laissaient passer ; les autres
 * revenaient une par une dès qu'on élargissait les filtres (Liam, puis Lyam,
 * puis Liham) : une carte sur dix chez qui trie beaucoup. Désormais :
 *  - un oui ou un neutre, ou un avis sur la graphie la plus donnée : c'est dit ;
 *  - un non à une graphie moins courante (Evann) laisse UNE chance à la plus
 *    courante (Evan) : là, c'est souvent l'orthographe qu'on refusait.
 * Une exception : si l'autre parent a jugé une autre graphie d'un son que
 * j'aime, elle passe quand même (melange) — sans quoi l'accord se perdrait.
 * La recherche, elle, retrouve toujours tout.
 */
const sonsJuges = computed(() => {
  const m = new Map<number, { fini: boolean; aime: boolean }>()
  const moi = g.etat.value?.moi?.user_id
  for (const v of g.votes.value ?? []) {
    if (v.user_id !== moi) continue
    const gp = g.parNom.value.get(v.prenom)?.gp
    if (gp === undefined || gp < 0) continue
    const s = m.get(gp) ?? { fini: false, aime: false }
    if (v.valeur > 0) s.aime = s.fini = true
    if (parSonTete.value.get(gp) === v.prenom) s.fini = true
    m.set(gp, s)
  }
  for (const nom of g.melange.value) {
    if (g.dejaVotes.value.has(nom)) continue
    const gp = g.parNom.value.get(nom)?.gp
    if (gp !== undefined && m.get(gp)?.aime) m.delete(gp)
  }
  return m
})

/** Tout ce qui reste a juger, graphie par graphie. Sert au balayage de
 *  famille, qui doit voir les graphies une a une. */
const dispoBrut = computed(() => {
  const juges = g.dejaVotes.value, vetos = g.vetos.value, sons = sonsJuges.value
  return passentLesFiltres.value.filter((p) => {
    if (juges.has(p.l) || vetos.has(p.l)) return false
    const s = sons.get(p.gp)
    return !s || (!s.fini && parSonTete.value.get(p.gp) === p.l)
  })
})

/**
 * Une carte par PRONONCIATION.
 *
 * Nelya, Nélya, Nélia, Nelia, Nëlya : cinq cartes pour une seule decision.
 * Le catalogue est trie par frequence, donc le premier survivant d'un groupe
 * est la graphie la plus repandue encore a juger — c'est elle qui porte la
 * carte, et les autres sont annoncees dessus. On collapse APRES le filtrage :
 * si une graphie a deja ete jugee seule, c'est la suivante qui prend la carte.
 */
const dispo = computed(() => {
  const chef = new Map<number, Prenom>()
  const suite = new Map<number, string[]>()
  for (const p of dispoBrut.value) {
    if (chef.has(p.gp)) suite.get(p.gp)!.push(p.l)
    else { chef.set(p.gp, p); suite.set(p.gp, []) }
  }
  const out: Prenom[] = []
  for (const p of chef.values()) {
    // On ECRASE toujours `variantes` : le catalogue y met toutes les graphies
    // du groupe, or un vote ne doit porter que sur celles que les filtres ont
    // laissees passer et qui restent a juger. Sans cet ecrasement, dire non a
    // Elyo repondrait pour un Hélio que la liste avait exclu.
    //
    // Sauf quand il n'y a rien a ecraser — le prenom n'a pas d'autre graphie,
    // ou elles sont toutes encore la : la fiche du catalogue sert telle
    // quelle. C'est le cas de neuf cartes sur dix, et recopier 7 500 fiches
    // apres chaque vote se payait.
    const restantes = suite.get(p.gp)!
    const toutes = p.variantes
    const pareil = toutes ? toutes.length === restantes.length && toutes.every((l, i) => l === restantes[i])
      : restantes.length === 0
    out.push(pareil ? p : { ...p, variantes: restantes })
  }
  return out
})

/**
 * CE QUE LA LISTE MET EN TÊTE PASSE DEVANT, filtres ou pas : les prénoms
 * ajoutés (FeuilleRecherche) et les prénoms du catalogue qu'un membre a
 * cherchés et aimés (VueGroupe, proposer).
 *
 * Quelqu'un de la liste les a choisis exprès : c'est une proposition faite
 * aux autres, pas une carte parmi dix-neuf mille. Ni les filtres (un « 2 à 3
 * syllabes » n'a pas à cacher l'arrière-grand-mère) ni l'ordre par affinité
 * ne les concernent : ils arrivent en tête, dans l'ordre où ils sont venus.
 * Jugés ou bloqués, ils sortent comme les autres.
 *
 * Une proposition emporte, comme toute carte, les graphies de sa prononciation
 * encore à juger dans la pile — des filtres changés depuis ont pu l'y faire
 * entrer : un geste pour un son, et la pile ne la remontre pas derrière.
 */
const pileParGroupe = computed(() => new Map(dispo.value.map(c => [c.gp, c])))
const enTeteAJuger = computed(() => {
  const juges = g.dejaVotes.value, vetos = g.vetos.value
  const restent = g.enTete.value.filter(p => !juges.has(p.l) && !vetos.has(p.l))
  if (restent.every(p => p.ajout)) return restent
  const pile = pileParGroupe.value
  return restent.map((p) => {
    if (p.ajout) return p
    const c = pile.get(p.gp)
    return { ...p, variantes: c ? [c.l, ...(c.variantes ?? [])].filter(l => l !== p.l) : [] }
  })
})

const TETE = 2
/** Le debut de l'ordre courant : de quoi tenir la tete de pile (deux cartes
 *  retenues, deux pour les remplacer). L'ordre change a chaque « oui » — ce
 *  qui ressemble aux prenoms aimes remonte, et au 3e oui on passe carrement
 *  du tri par frequence au tri par affinite (useCatalogue : ordonner). On
 *  n'en calcule que le debut : ranger toute la pile apres chaque vote pour
 *  n'en montrer que deux cartes etait du travail perdu. */
const devant = computed(() => {
  const a = enTeteAJuger.value
  if (!a.length) return premiers(dispo.value, g.aimes.value, TETE * 2)
  if (a.length >= TETE * 2) return a.slice(0, TETE * 2)
  // Une proposition dont la prononciation est aussi dans la pile : une carte.
  const sons = new Set(a.map(p => p.gp))
  const suite = premiers(dispo.value, g.aimes.value, TETE * 4).filter(p => !sons.has(p.gp))
  return [...a, ...suite].slice(0, TETE * 2)
})

/**
 * LA TETE DE PILE EST FIGEE.
 *
 * L'ordre est recalcule a chaque vote. Sans ce verrou, le prenom qu'on
 * apercevait derriere la carte n'etait pas celui qui arrivait ensuite : il
 * etait remplace par un autre au moment meme du vote, ce qui se voyait comme
 * un rechargement. Promettre une carte et en donner une autre, c'est le seul
 * endroit de l'app ou l'interface ment.
 *
 * Les deux cartes visibles sont donc retenues telles quelles ; tout
 * reordonnancement, tout ajout ne s'applique qu'A PARTIR DE LA TROISIEME. Une
 * carte retenue qui cesse d'etre valable (votee, veto, sortie par un filtre)
 * est lachee — c'est le seul cas ou la tete bouge toute seule.
 *
 * Cout : l'affinite ne prend effet qu'une carte plus tard. Cela ne se voit pas.
 */
const tete = shallowRef<Prenom[]>([])

/**
 * DE TEMPS EN TEMPS, UN PRÉNOM QUE L'AUTRE A DÉJÀ JUGÉ, tant qu'il en
 * reste. Sans cela, chacun suit ses propres goûts et les deux piles ne se
 * croisent presque jamais : pas d'accord, faute d'avoir jugé les mêmes.
 *
 * Le rythme se règle sur les matchs (oui de tous) déjà faits. Une carte sur
 * trois pour tout le monde (29/12) épuisait les oui de l'autre dans les
 * prénoms de départ : tous les matchs d'un coup, puis plus de raison de
 * revenir. Une sur cinq jusqu'aux deux premiers matchs (un couple qui n'en a
 * aucun s'en va aussi), puis une sur douze : à peu près une par jour gratuit.
 * Liste débloquée : une sur trois, on a payé pour avancer.
 *
 * Rien ne le signale, et ce n'est pas forcément un oui (server/utils/votes.ts,
 * melange). Les filtres tiennent : un prénom qu'ils écartent n'y entre pas.
 * Ce que la liste met en tête exprès (enTeteAJuger) garde la priorité.
 */
const PREMIERS_MATCHS = 2
const pasMelange = computed(() => paye.value ? 3
  : g.communs.value.filter((c: any) => !c.nb_neutres).length < PREMIERS_MATCHS ? 5 : 12)
let depuisMele = 0
function prochainMele(garde: Prenom[]): Prenom | null {
  const sons = new Set(garde.map(p => p.gp))
  for (const nom of g.melange.value) {
    const gp = g.parNom.value.get(nom)?.gp
    if (gp === undefined || sons.has(gp)) continue
    const c = pileParGroupe.value.get(gp)
    if (c) return c
  }
  return null
}
/** L'autre trie peut-être en ce moment : on relit tous les 20 votes. */
const RELIRE_MELANGE = 20
let depuisMelange = 0

watch(devant, (premieres) => {
  const pile = dispo.value
  const garde: Prenom[] = []
  const vus = new Set<string>()
  for (const p of tete.value) {
    // on reprend l'objet a jour (un prenom ajoute ou propose n'est pas dans `dispo`)
    const frais = enTeteAJuger.value.find(x => x.l === p.l)
      ?? (p.ajout ? undefined : pile.find(x => x.l === p.l))
    if (frais && !vus.has(p.l)) { garde.push(frais); vus.add(p.l) }
  }
  const voulus = new Set(enTeteAJuger.value.map(p => p.l))
  for (const p of premieres) {
    if (garde.length >= TETE) break
    if (vus.has(p.l)) continue
    if (!voulus.has(p.l)) {
      const mele = ++depuisMele >= pasMelange.value ? prochainMele(garde) : null
      if (mele) {
        depuisMele = 0
        garde.push(mele); vus.add(mele.l)
        if (garde.length >= TETE) break
        if (vus.has(p.l)) continue
        depuisMele++
      }
    }
    garde.push(p); vus.add(p.l)
  }
  tete.value = garde
}, { immediate: true })

/**
 * UN PRÉNOM DEMANDÉ PAR L'ADRESSE PASSE DEVANT TOUT.
 *
 * Le bouton d'une fiche publique (scripts/seo.mjs) mène ici avec
 * `?prenom=louise`, au besoin à travers la connexion et la création de la
 * liste. La connexion a promis « votre liste commencera par Louise » : c'est
 * donc la première carte, même si les filtres l'écartent — on est venu pour
 * elle. Comme toute carte, elle emporte les autres graphies du même son encore
 * à juger ; c'est simplement celle qu'on a demandée qui fait face.
 *
 * L'épingle se pose AU-DESSUS de la tête figée, sans la toucher : dès qu'elle
 * est jugée (ou reçoit un veto), elle se lâche, et la carte qu'on voyait
 * derrière est bien celle qui arrive.
 */
const epingle = shallowRef<Prenom | null>(null)
/** Epingle depuis la recherche un prenom DEJA juge : on le rejuge. Le vote
 *  existant ne doit donc pas la lacher tout de suite (voir le watch). */
let epingleDejaJuge = false
const couverts = computed(() => new Set(epingle.value
  ? [epingle.value.l, ...(epingle.value.variantes ?? [])] : []))

const carte = computed(() => epingle.value ?? tete.value[0] ?? null)
const suivante = computed(() => epingle.value
  ? tete.value.find(p => !couverts.value.has(p.l)) ?? null
  : tete.value[1] ?? null)

/**
 * L'épingle survit à un rechargement et au mur du jour : quelqu'un qui arrive
 * d'une fiche avec ses prénoms du jour déjà jugés retrouve Louise demain, en
 * premier, comme promis. Elle se lâche au jugement, pas avant.
 */
const cleEpingle = `pr_epingle_${g.gid}`
function retenirEpingle(nom: string | null) {
  try {
    if (nom) localStorage.setItem(cleEpingle, nom)
    else localStorage.removeItem(cleEpingle)
  } catch { /* navigation privee : l'epingle vit le temps de la page */ }
}

watch([() => g.dejaVotes.value, () => g.vetos.value, () => g.ajouts.value], ([votes, vetos, ajouts]) => {
  const e = epingle.value
  // Un prénom ajouté que son auteur vient de retirer : plus de carte à tenir.
  const retire = !!e?.ajout && !ajouts.some(x => x.l === e.l)
  if (e && (retire || vetos.has(e.l) || (!epingleDejaJuge && votes.has(e.l)))) {
    epingle.value = null
    retenirEpingle(null)
  }
})

/**
 * Choisi dans la recherche : il passe devant, meme deja juge — le rejuger
 * remplace l'ancien vote. Bloque, il ne revient pas (la recherche ne le
 * propose d'ailleurs pas).
 */
function epinglerChoisi(nom: string) {
  const p = g.parNom.value.get(nom)
  if (!p || g.vetos.value.has(p.l)) return
  const groupe = dispo.value.find(c => c.gp === p.gp)
  const autres = groupe ? [groupe.l, ...(groupe.variantes ?? [])].filter(l => l !== p.l) : []
  epingleDejaJuge = g.dejaVotes.value.has(p.l)
  epingle.value = { ...p, variantes: autres }
  retenirEpingle(p.l)
  // Le mur du jour cache la pile : on montre au moins sa fiche, et il attend
  // son tour en tete.
  if (quotaAtteint.value) {
    g.ouvrirFiche(p.l)
    dire(t('SectionTrier.passeraEnPremier', { nom: p.l }))
  }
}

/** Ce que j'en avais dit, pour la carte d'un prenom rejuge. */
const dejaDit = computed<number | null>(() => {
  const e = epingle.value
  if (!e || !epingleDejaJuge || carte.value?.l !== e.l) return null
  const moi = g.etat.value?.moi?.user_id
  const v = g.votes.value.find((x: any) => x.user_id === moi && x.prenom === e.l)?.valeur
  return v === 0 || v === 1 || v === 2 ? v : null
})

/** Un message court, qui passe par-dessus sans rien bloquer. */
const info = ref('')
let minuteurInfo: any = null
function dire(texte: string) {
  info.value = texte
  clearTimeout(minuteurInfo)
  minuteurInfo = setTimeout(() => { info.value = '' }, 5000)
}
onUnmounted(() => clearTimeout(minuteurInfo))

/**
 * Déjà jugé, déjà en accord, sous veto : on ne le remet pas en jeu — on le
 * dit. Un veto se dit sans son auteur, comme partout ailleurs dans l'app.
 */
function epingler(demande: string, depuisAdresse: boolean) {
  // Un prénom ajouté par la liste s'épingle aussi (retenu avant un
  // rechargement) : il n'est pas au catalogue, on le cherche à son nom exact.
  const p = trouverPrenom(g.catalogue.value, demande)
    ?? g.ajouts.value.find(x => memeAjout(x.l, demande)) ?? null
  const jugeOuVeto = !!p && (g.dejaVotes.value.has(p.l) || g.vetos.value.has(p.l))
  if (!p || jugeOuVeto) retenirEpingle(null)
  if (!p) return
  if (jugeOuVeto) {
    // Retrouvée après un rechargement, elle a pu être jugée entre-temps
    // (« La liste », un autre appareil) : on la lâche sans rien dire.
    if (!depuisAdresse) return
    const moi = g.etat.value?.moi?.user_id
    const v = g.votes.value.find((x: any) => x.user_id === moi && x.prenom === p.l)?.valeur
    const pris = g.parDejaPris.value.get(p.l)
    dire(g.communs.value.some((c: any) => c.prenom === p.l || c.memes?.some((m: any) => m.prenom === p.l))
      ? t('SectionTrier.dejaAccords', { nom: p.l })
      : pris
        ? t('SectionTrier.dejaPris', { nom: p.l, motif: pris.motif })
      : g.vetos.value.has(p.l)
        ? t('SectionTrier.dejaVeto', { nom: p.l })
        : v === 0 || v === 1 || v === 2
          ? t(`SectionTrier.dejaDit${v}`, { nom: p.l })
          : t('SectionTrier.dejaJuge', { nom: p.l }))
    return
  }
  const groupe = dispo.value.find(c => c.gp === p.gp)
  const autres = groupe
    ? [groupe.l, ...(groupe.variantes ?? [])].filter(l => l !== p.l)
    : []
  epingleDejaJuge = false
  epingle.value = { ...p, variantes: autres }
  retenirEpingle(p.l)
}

/**
 * Lue une fois, quand la liste est prête : la demande de l'adresse d'abord,
 * sinon celle qu'on avait retenue.
 */
let demandeLue = false
watch(() => g.pret.value, (pret) => {
  if (!pret || demandeLue) return
  demandeLue = true
  const d = route.query.prenom
  if (typeof d === 'string' && d.trim()) {
    epingler(d.slice(0, 60), true)
    // L'adresse redevient celle de la liste : recharger ne rejoue pas le message.
    const u = new URL(location.href)
    u.searchParams.delete('prenom')
    u.searchParams.delete('ref')
    history.replaceState(history.state, '', u.pathname + u.search + u.hash)
    return
  }
  let retenue: string | null = null
  try { retenue = localStorage.getItem(cleEpingle) } catch { /* stockage bloque */ }
  if (retenue) epingler(retenue, false)
}, { immediate: true })

/** Combien de cartes restent dans la pile (une par prononciation). */
const nbPossibles = computed(() => {
  const a = enTeteAJuger.value
  // une proposition dont le son est aussi dans la pile n'y fait qu'une carte
  const enPlus = a.every(p => p.ajout) ? a.length
    : a.filter(p => p.ajout || !pileParGroupe.value.has(p.gp)).length
  return dispo.value.length + enPlus
})
const plafond = computed(() => HYGIENE + bonus.value)

/** Le mur vient-il du depart de la LISTE (nouveau membre sur une liste deja
 *  bien entamee) plutot que du sien ? On ne dit pas la meme chose. */
const departListeEpuise = computed(() => {
  const d = quotaServeur.value?.depart
  return !!d && d.fait < d.limite && d.liste_fait >= d.liste_limite
})
const nbAccords = computed(() => g.communs.value.length)

/**
 * Le passage du depart au filet se dit une fois, au moment ou il arrive.
 * Sans ca, le compteur « 165 restants » tombait a 15 sans explication, et
 * le mur arrivait comme une punition.
 */
const bascule = ref(false)
watch(() => quotaVif.value?.phase, (phase, avant) => {
  if (avant === 'depart' && phase === 'jour' && (quotaVif.value?.reste_jour ?? 0) > 0) {
    bascule.value = true
    setTimeout(() => { bascule.value = false }, 5000)
  }
})
/**
 * LE DERNIER GESTE DU JOUR SE SAIT D'AVANCE.
 *
 * Le serveur dit ce qui reste : à 1, la carte de devant est la dernière
 * qu'on jugera aujourd'hui. On le savait, et on montrait quand même la
 * suivante — derrière la carte, puis devant le temps que la réponse du vote
 * arrive : une carte promise, aussitôt reprise par le mur. Désormais rien
 * derrière la dernière carte, et le mur tombe dès qu'elle s'envole, sans
 * attendre le serveur (sa réponse le confirme, ou le lève si le vote n'a pas
 * pu partir). Sur une liste débloquée, le plafond d'hygiène fait de même :
 * `faits` y monte au moment du geste, le mur tombait déjà à temps.
 */
const dernierGeste = computed(() => paye.value
  ? faits.value + 1 >= plafond.value
  : reste.value === 1)
const murAnticipe = ref(false)
const quotaAtteint = computed(() => murAnticipe.value
  || (paye.value ? faits.value >= plafond.value : (reste.value !== null && reste.value <= 0)))

/**
 * Bloque par la version gratuite : l'offre s'ouvre d'elle-meme, DEUX fois au
 * plus par jour et par liste. Une fois quand le mur tombe, une fois en
 * revenant sur l'onglet « Trier ». Apres, plus rien jusqu'au lendemain : le
 * bouton du mur reste la pour qui veut. Au-dela, une offre qui insiste se
 * ferme par reflexe sans etre lue.
 * Un observateur ne peut pas payer : on ne lui montre rien.
 */
const jObserve = computed(() => g.etat.value?.moi?.role === 'observateur')
const bloqueGratuit = computed(() => quotaAtteint.value && !paye.value && !jObserve.value)
// Là où rien ne se vend (l'app Android ; l'app iOS tant que l'App Store
// n'a pas donné son prix), pas d'offre qui s'ouvre, et le mur ne dit que
// « à demain » (useVente). Le prix est celui du site, ou celui d'Apple.
const vente = useVente()
const prixListe = computed(() => prixLocal(vente.prix))
const OFFRE_MAX_JOUR = 2
const jourLocal = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` }
const cleOffre = () => `pr_offre_${g.gid}_${jourLocal()}`
function offresVues(): number {
  try { return Number(localStorage.getItem(cleOffre())) || 0 } catch { return 0 }
}
let offresSession = 0 // si le stockage est bloque, on compte au moins en memoire
let minuteurOffre: any = null
function proposerOffre(delai = 0) {
  clearTimeout(minuteurOffre)
  minuteurOffre = setTimeout(() => {
    if (!vente.ouverte || !bloqueGratuit.value || !props.actif) return
    if (document.querySelector('[aria-modal="true"]')) return
    const vues = Math.max(offresVues(), offresSession)
    if (vues >= OFFRE_MAX_JOUR) return
    offresSession = vues + 1
    try { localStorage.setItem(cleOffre(), String(offresSession)) } catch { /* memoire seule */ }
    g.ouvrirDebloquer()
  }, delai)
}
// 1) Le mur tombe pendant le tri. Le delai laisse la derniere carte finir
//    son envol. Pas a l'ouverture d'une liste deja bloquee : ce n'est pas
//    « atteindre le max », c'est revenir voir ses accords.
/**
 * Au PREMIER mur, dans l'app des stores, la feuille qui s'ouvre propose le
 * rappel du lendemain (FeuilleRappel) et non l'offre : une fois par
 * téléphone, et seulement à qui n'a encore rien décidé. Une seule feuille à
 * la fois : l'offre attend le retour sur l'onglet, ou son bouton sur le mur.
 */
const push = usePush()
const rappelOuvert = ref(false)
const CLE_RAPPEL = 'pr_rappel_propose'
let rappelSession = false
let minuteurRappel: any = null
function rappelAProposer() {
  if (rappelSession || push.etat.value !== 'a-demander') return false
  try { return !localStorage.getItem(CLE_RAPPEL) } catch { return true }
}
function proposerRappel(delai: number) {
  clearTimeout(minuteurRappel)
  minuteurRappel = setTimeout(() => {
    if (!bloqueGratuit.value || !props.actif || !rappelAProposer()) return
    if (document.querySelector('[aria-modal="true"]')) return
    rappelSession = true
    try { localStorage.setItem(CLE_RAPPEL, '1') } catch { /* mémoire seule */ }
    rappelOuvert.value = true
  }, delai)
}
onUnmounted(() => clearTimeout(minuteurRappel))
let aVoteIci = false // le mur doit tomber SOUS un vote, pas au chargement
watch(bloqueGratuit, (b, avant) => {
  if (!b || avant || !aVoteIci) return
  if (rappelAProposer()) proposerRappel(700)
  else proposerOffre(700)
})
// 2) Retour sur l'onglet « Trier » alors que la liste est bloquee.
watch(() => props.actif, (a, avant) => { if (a && avant === false) proposerOffre(250) })
onUnmounted(() => clearTimeout(minuteurOffre))

/**
 * Seul dans la liste, au 50e prénom jugé : on propose d'inviter l'autre
 * parent. C'est là que l'app prend son sens (les accords), et c'est le
 * moment où l'on a assez trié pour y croire, avant que le mur ne tombe.
 * Une fois par liste, sous un vote (pas au chargement), jamais par-dessus
 * une autre feuille. Le mur, lui, garde un bouton pour qui le veut.
 */
const SEUIL_INVITATION = 50
const decideurs = computed(() => (g.etat.value?.avancement ?? []).filter((m: any) => m.role !== 'observateur'))
const seulIci = computed(() => !jObserve.value && decideurs.value.length <= 1
  && !!g.etat.value?.groupe?.code_invitation)
const mesJuges = computed(() => {
  const moi = g.etat.value?.moi?.user_id
  return Number((g.etat.value?.avancement ?? []).find((m: any) => m.user_id === moi)?.votes ?? 0)
})
const inviterOuvert = ref(false)
const cleInvite = () => `pr_invite_${g.gid}`
let inviteSession = false
let minuteurInvite: any = null
function invitationDejaVue() {
  if (inviteSession) return true
  try { return !!localStorage.getItem(cleInvite()) } catch { return false }
}
watch(mesJuges, (n, avant) => {
  if (!aVoteIci || n < SEUIL_INVITATION || (avant ?? 0) >= SEUIL_INVITATION) return
  if (!seulIci.value || invitationDejaVue()) return
  clearTimeout(minuteurInvite)
  minuteurInvite = setTimeout(() => {
    if (!props.actif || !seulIci.value || invitationDejaVue()) return
    if (document.querySelector('[aria-modal="true"]')) return
    inviteSession = true
    try { localStorage.setItem(cleInvite(), '1') } catch { /* mémoire seule */ }
    inviterOuvert.value = true
  }, 700)
})
onUnmounted(() => clearTimeout(minuteurInvite))

/** Le mur ne laisse pas repartir les mains vides : ce que j'ai aimé. */
const mesCoups = computed(() => {
  const moi = g.etat.value?.moi?.user_id
  const vus = new Set<string>()
  const r: string[] = []
  for (const v of [...(g.votes.value ?? [])].reverse()) {
    if (v.user_id !== moi || v.valeur !== 2 || vus.has(v.prenom)) continue
    vus.add(v.prenom); r.push(v.prenom)
  }
  return r
})
const APERCU = 8

// Bloque devant le mur : si l'autre parent paie pendant ce temps, le mur doit
// tomber tout seul. Une relecture legere toutes les 15 s, seulement ici,
// seulement ecran allume (le retour sur l'app, lui, relit dans VueGroupe).
let sondagePaiement: any = null
watch(() => bloqueGratuit.value && props.actif, (oui) => {
  clearInterval(sondagePaiement)
  if (oui) sondagePaiement = setInterval(() => {
    if (document.visibilityState === 'visible') g.verifierPaiement()
  }, 15000)
}, { immediate: true })
onUnmounted(() => clearInterval(sondagePaiement))

/**
 * Vrai le temps qu'un vote remplace la carte de devant.
 *
 * Dans ce cas precis, la carte qui arrive est celle qu'on regardait deja
 * derriere, montee a sa taille reelle pendant le vol. La reanimer d'un
 * `scale(.94) opacity(.25)` la faisait re-apparaitre alors qu'elle etait
 * deja la — et laissait la place, une demi-seconde, a la carte d'encore
 * derriere. L'animation d'arrivee garde tout son sens quand la pile change
 * pour une autre raison : un filtre, un prenom remis en jeu.
 */
const echange = ref(false)

// --- veto : déjà pris, ou autre raison ------------------------------------
// Ça ne se pose pas d'un geste : la feuille demande pourquoi (FeuilleEcarter).
const vetoPour = ref<Prenom | null>(null)

function demanderVeto() {
  if (!carte.value) return
  vetoPour.value = carte.value
}

/** La ligne de contexte sous le nom de la liste : ou j'en suis, ce qui reste. */
const contexte = computed(() => g.pret.value
  ? (paye.value
      ? t('SectionTrier.contexteJuges', { faits: faits.value, plafond: plafond.value, possibles: nombre(nbPossibles.value) })
      : reste.value === 1
        ? t('SectionTrier.contexteDernier', { possibles: nombre(nbPossibles.value) })
        : t('SectionTrier.contexteRestants', { reste: reste.value ?? '…', possibles: nombre(nbPossibles.value) }))
  : '…')

onMounted(() => {
  faits.value = Number(localStorage.getItem(cleJour) ?? 0)
  bonus.value = Number(localStorage.getItem(`${cleJour}_bonus`) ?? 0)
})

/** « Encore 40 » doit tenir jusqu'a demain, pas jusqu'au prochain F5. */
function encore() {
  bonus.value += PAS_BONUS
  localStorage.setItem(`${cleJour}_bonus`, String(bonus.value))
}

// --- geste ----------------------------------------------------------------
const dx = ref(0), dy = ref(0), glisse = ref(false)
const envol = ref(false)
let x0 = 0, y0 = 0, axe: 'x' | 'y' | null = null
let tDebut = 0
/** Au-dela, un appui n'est plus un toucher : on tient la carte, on hesite. */
const TOUCHER_MS = 400
// UN SEUL seuil, et c'est voulu : le bandeau « Oui » est une promesse, pas un
// avertissement. Tant qu'il n'apparaissait qu'a la moitie du seuil de
// validation, il fallait pousser deux fois plus loin que ce que l'ecran
// annoncait. Il s'affiche desormais exactement quand relacher suffit.
const SEUIL = 52
// Un geste vif vaut un geste long : au-dela de cette vitesse on valide meme
// sans atteindre le seuil, sinon un « flick » ne fait rien. Le seuil est haut
// exprES : a 0,55 px/ms un glisse pose de 28 px passait pour un flick et
// votait tout seul. Un vrai flick depasse le millier de pixels par seconde.
const VITESSE = 1.1    // px/ms

// Vitesse du doigt : on garde les positions des ~110 dernieres ms et on
// mesure dessus. Une moyenne glissante exponentielle partait de zero et
// n'avait pas le temps de monter sur un flick de deux trames — elle plafonnait
// a 0,45 px/ms la ou le doigt allait a 2. Une fenetre dit la verite tout de
// suite.
const FENETRE = 110
let trace: { x: number, t: number }[] = []
function debut(e: PointerEvent) {
  if (quotaAtteint.value) return
  // Un geste qui commence sur un bouton appartient au bouton. Sans ce
  // garde-fou, setPointerCapture detourne la suite des evenements vers la
  // carte et le clic n'arrive JAMAIS : « Favoris », « Plus d'informations » et
  // « Écarter la famille » etaient inertes.
  if ((e.target as HTMLElement)?.closest?.('button')) return
  glisse.value = true; axe = null; x0 = e.clientX; y0 = e.clientY
  tDebut = performance.now()
  trace = [{ x: e.clientX, t: tDebut }]
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function bouge(e: PointerEvent) {
  if (!glisse.value) return
  const ax = e.clientX - x0, ay = e.clientY - y0
  if (!axe && Math.hypot(ax, ay) > 8) axe = Math.abs(ax) > Math.abs(ay) ? 'x' : 'y'
  dx.value = axe === 'y' ? 0 : ax
  dy.value = axe === 'x' ? 0 : Math.min(0, ay)
  const t = performance.now()
  trace.push({ x: e.clientX, t })
  while (trace.length > 2 && t - trace[0]!.t > FENETRE) trace.shift()
}
/**
 * TOUCHER LA CARTE OUVRE LA FICHE.
 *
 * Un toucher, c'est un appui bref qui n'a pas bouge (l'axe ne s'est jamais
 * decide : moins de 8 px). Tout le reste est un glissement. Un pointercancel
 * — le navigateur reprend la main — n'ouvre jamais rien.
 */
function fin(e?: PointerEvent) {
  if (!glisse.value) return
  const touche = e?.type === 'pointerup' && axe === null
    && performance.now() - tDebut < TOUCHER_MS
  glisse.value = false; axe = null
  if (touche) {
    dx.value = 0; dy.value = 0
    if (carte.value) g.ouvrirFiche(carte.value.l)
    return
  }
  const a = trace[0], b = trace[trace.length - 1]
  const vx = a && b && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0
  // Un doigt qui s'arrete avant de se lever n'a pas « lance » la carte : sans
  // ce garde-fou, la derniere vitesse connue resterait vraie indefiniment,
  // puisque plus aucun pointermove n'arrive.
  const arrete = !b || performance.now() - b.t > 90
  const vif = !arrete && Math.abs(vx) > VITESSE && Math.abs(dx.value) > SEUIL / 2
  if (dy.value < -SEUIL && Math.abs(dx.value) < SEUIL) voter(1)
  else if (dx.value > SEUIL || (vif && vx > 0)) voter(2)
  else if (dx.value < -SEUIL || (vif && vx < 0)) voter(0)
  else { dx.value = 0; dy.value = 0 }
}

const intention = computed(() => {
  if (dy.value < -SEUIL && Math.abs(dx.value) < SEUIL) return 'neutre'
  if (dx.value > SEUIL) return 'oui'
  if (dx.value < -SEUIL) return 'non'
  return null
})
const style = computed(() => glisse.value || dx.value || dy.value
  ? {
      transform: `translate(${dx.value}px, ${dy.value}px) rotate(${dx.value / 24}deg)`,
      opacity: envol.value ? 0 : 1,
      transition: glisse.value
        ? 'none'
        : envol.value
          ? 'transform .34s cubic-bezier(.32,0,.4,1), opacity .34s ease-in'
          : 'transform .2s'
    }
  : {})

/** Envoie la carte hors de l'ecran dans la direction du vote. */
function envoler(valeur: 0 | 1 | 2) {
  const L = window.innerWidth || 400
  if (valeur === 2)      { dx.value = L * 1.15;  dy.value = -70 }
  else if (valeur === 0) { dx.value = -L * 1.15; dy.value = -70 }
  else                   { dx.value = 0;         dy.value = -(window.innerHeight || 800) }
  envol.value = true
}

// --- clavier et lecteur d'ecran -------------------------------------------
/**
 * Trier sans le doigt (WCAG 2.1.1, RGAA 7.3).
 *
 * Le glissement n'est qu'un raccourci : les trois boutons font la meme chose,
 * et au clavier les fleches aussi — gauche non, droite oui, bas neutre, dans
 * le sens ou la carte part. Rien quand on ecrit dans un champ, quand un
 * dialogue est ouvert ou quand cet onglet n'est pas celui qu'on regarde.
 */
function auClavier(e: KeyboardEvent) {
  if (!props.actif || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
  if (document.querySelector('[aria-modal="true"]')) return
  const cible = e.target as HTMLElement | null
  if (cible?.closest('input, textarea, select, [contenteditable="true"]')) return
  const v = e.key === 'ArrowLeft' ? 0 : e.key === 'ArrowRight' ? 2 : e.key === 'ArrowDown' ? 1 : null
  if (v === null) return
  e.preventDefault()
  voter(v)
}
onMounted(() => window.addEventListener('keydown', auClavier))
onUnmounted(() => window.removeEventListener('keydown', auClavier))

/**
 * Ce qu'un lecteur d'ecran doit entendre quand la carte change. Le focus
 * reste sur le bouton qu'on vient d'utiliser : sans cette annonce, on vote
 * « oui » et rien ne dit quel prenom vient d'arriver.
 */
const annonce = ref('')
watch(carte, (c, avant) => {
  if (!c) { annonce.value = ''; return }
  if (avant && avant.l === c.l) return
  const n = c.variantes?.length ?? 0
  annonce.value = n
    ? t('SectionTrier.annonceGraphies', { nom: c.l, n })
    : c.l
})

// --- actions --------------------------------------------------------------
/**
 * « Qui en est », dans les réglages, compte mes prénoms jugés : il suit chaque
 * geste. Il restait sur le chiffre du chargement de la liste, et l'on lisait
 * « 0 jugé » juste après avoir jugé. Un prénom, pas ses graphies : c'est ce
 * que compte le serveur (migration 0006).
 */
function compterJuges(n: number) {
  const moi = g.etat.value?.moi?.user_id
  const a = (g.etat.value?.avancement ?? []).find((m: any) => m.user_id === moi)
  if (a && n > 0) a.votes = (a.votes ?? 0) + n
}

/**
 * Ranger ce que le serveur vient de répondre dans les votes connus.
 *
 * Le tri ne rechargeait rien : après un geste, la loupe ne disait pas « Oui »
 * sur le prénom qu'on venait d'aimer, et « À revoir » restait sur l'état
 * d'avant jusqu'au prochain rechargement. La réponse du vote contient déjà
 * tout ce qu'il faut : les votes sur CE prénom, le mien compris, visibles
 * maintenant que j'ai jugé (vote aveugle). Ils remplacent ceux qu'on avait.
 *
 * Les autres graphies : le serveur n'écrit mon vote dessus que s'il n'y en
 * avait pas un porté à la main. On n'ajoute donc que celles qui manquent.
 */
function rangerVotes(prenom: string, variantes: string[], valeur: number, revenus: any[] = []) {
  const moi = g.etat.value?.moi
  if (!moi) return
  const pseudo = (g.etat.value?.avancement ?? []).find((m: any) => m.user_id === moi.user_id)?.pseudo ?? ''
  const miens = new Set(g.votes.value.filter((v: any) => v.user_id === moi.user_id).map((v: any) => v.prenom))
  if (!miens.has(prenom)) compterJuges(1)
  const suite = g.votes.value.filter((v: any) => v.prenom !== prenom)
  const surCeluiCi = revenus.filter((v: any) => v?.prenom === prenom && typeof v.valeur === 'number')
  if (!surCeluiCi.some((v: any) => v.user_id === moi.user_id)) {
    surCeluiCi.push({ prenom, user_id: moi.user_id, pseudo, valeur })
  }
  for (const nom of variantes) {
    if (!miens.has(nom)) suite.push({ prenom: nom, user_id: moi.user_id, pseudo, valeur })
  }
  g.votes.value = [...suite, ...surCeluiCi]
}

async function voter(valeur: 0 | 1 | 2) {
  const p = carte.value
  if (!p || quotaAtteint.value || envol.value) return
  const etaitEpingle = epingle.value === p
  aVoteIci = true
  // Un prenom rejuge depuis la recherche : il etait deja dans mes votes.
  const rejuge = etaitEpingle && epingleDejaJuge
  // Le dernier geste gratuit du jour : le mur prendra la place de la pile
  // des que la carte sera partie (voir dernierGeste).
  const dernier = dernierGeste.value && !paye.value

  // On laisse la carte partir AVANT de toucher a la pile : si on retire le
  // prenom tout de suite, le noeud est remplace et il n'y a plus rien a
  // animer — c'est ce qui donnait l'impression que la carte « saute ».
  envoler(valeur)
  await new Promise(r => setTimeout(r, 330))

  if (dernier) murAnticipe.value = true
  echange.value = true
  // Les autres graphies du meme son quittent la pile avec la carte : sans ca
  // elles reviendraient une par une, ce qui est exactement ce qu'on evite.
  const variantes = p.variantes ?? []
  if (etaitEpingle) { epingle.value = null; epingleDejaJuge = false; retenirEpingle(null) }
  g.dejaVotes.value = new Set([...g.dejaVotes.value, p.l, ...variantes])
  if (valeur === 2) g.aimes.value = [...g.aimes.value, p]
  faits.value++
  localStorage.setItem(cleJour, String(faits.value))
  dx.value = 0; dy.value = 0; envol.value = false
  // apres que l'arrivee sans animation a ete mise en place
  setTimeout(() => { echange.value = false }, 60)
  const r = await $fetch<any>(`/api/groupes/${g.gid}/vote`,
    { method: 'POST', body: { prenom: p.l, valeur, variantes } })
    .catch((err: any) => {
      // 402 : le serveur a dit non. On remet le prenom dans la pile plutot que
      // de laisser croire qu'il a ete juge.
      if (err?.statusCode === 402 || err?.response?.status === 402) {
        const d = err?.data?.data?.quota ?? err?.data?.quota
        if (d) quotaVif.value = d
        const s = new Set(g.dejaVotes.value)
        // Rejuge, il l'etait deja avant : son ancien vote tient toujours.
        if (!rejuge) { s.delete(p.l); for (const v of variantes) s.delete(v) }
        g.dejaVotes.value = s
        if (valeur === 2) g.aimes.value = g.aimes.value.filter(x => x.l !== p.l)
        faits.value = Math.max(0, faits.value - 1)
        // Le prénom demandé n'a pas été jugé : il reprend sa place devant.
        if (etaitEpingle) { epingleDejaJuge = rejuge; epingle.value = p; retenirEpingle(p.l) }
      }
      return null
    })
  if (r?.quota) quotaVif.value = r.quota
  if (r && ++depuisMelange >= RELIRE_MELANGE) { depuisMelange = 0; g.rechargerMelange() }
  // Le serveur a parle : c'est son quota qui tient le mur, ou le leve (un
  // vote qui n'a pas pu partir n'a rien consomme).
  murAnticipe.value = false
  // Un vote change : la loupe, « Mes choix » et « À revoir » doivent le voir
  // tout de suite, sans recharger toute la liste à chaque geste.
  if (r) rangerVotes(p.l, variantes, valeur, r.votes)
  // Un prénom rejugé peut faire ou défaire un accord.
  if (r && rejuge) g.rechargerCommuns()

  // Le serveur ne renvoie les votes des autres QUE parce qu'on vient de voter
  // (regle du vote aveugle, cf. server/utils/votes.ts).
  //
  // Les observateurs ne comptent pas ici, des deux cotes : ni dans le nombre
  // de voix qu'on attend, ni parmi celles qui doivent dire oui. Sans ce
  // filtre, inviter sa mere supprimait purement et simplement l'ecran du
  // match — elle n'avait pas juge, donc l'accord n'etait jamais « complet ».
  const decideurs = (g.etat.value?.avancement ?? [])
    .filter((m: any) => m.role !== 'observateur')
  const estDecideur = new Set(decideurs.map((m: any) => m.user_id))
  const moiId = g.etat.value?.moi?.user_id
  const visibles = (r?.votes ?? []).filter((v: any) =>
    v.valeur !== undefined && v.pseudo && v.user_id !== moiId)
  const tous = (r?.votes ?? []).filter((v: any) =>
    v.valeur !== undefined && v.pseudo && estDecideur.has(v.user_id))
  const autres = tous.filter((v: any) => v.user_id !== moiId)

  // Un prénom épinglé (cherché, ou demandé par l'adresse) et aimé : il est
  // proposé aux autres, en tête de leur pile — sans quoi ils ne le verraient
  // pas, ou des milliers de cartes plus loin. Sans un mot, ici ni chez eux
  // (VueGroupe, proposer). Un non reprend ma proposition, si c'en était une.
  if (r && valeur === 0) g.retirerProposition(p.l).catch(() => null)
  else if (r && etaitEpingle) {
    const jugeParTous = decideurs.length > 1 && autres.length >= decideurs.length - 1
    g.proposer(p.l, jugeParTous).catch(() => null)
  }

  if (!visibles.length) return

  // Accord total : j'ai dit oui, et tous ceux qui ont vote ont dit oui aussi.
  const nbMembres = decideurs.length || 2
  const accord = valeur === 2 && autres.every((v: any) => v.valeur === 2)
                 && tous.length >= nbMembres
  if (accord) {
    // La fête est tenue par la liste : on a pu quitter le tri avant la
    // réponse, et elle doit arriver là où l'on est (voir feter).
    g.feter(p.l, autres.map((v: any) => v.pseudo))
    // La pastille des accords doit le compter sans attendre qu'on recharge.
    g.rechargerCommuns()
    return
  }
  // ON NE DIT JAMAIS QU'ON VOUS A REFUSE UN PRENOM.
  //
  // Le bandeau annoncait « Alice : non » juste apres votre oui. C'est une
  // mauvaise nouvelle servie au pire moment, sur un prenom que vous veniez
  // d'aimer, et ca punit celui qui swipe le plus. Au bout de trois, on trie
  // en se demandant ce que l'autre va en penser — c'est exactement ce que le
  // vote aveugle est cense empecher.
  //
  // L'accord se dit, le refus ne se dit pas. Le desaccord a deja son endroit,
  // choisi et calme : le volet « A revoir » du classement, ou on y va quand on
  // veut, pas quand l'app le decide.
  //
  // Le bandeau, lui, compte les observateurs : « Mamie aussi », c'est
  // exactement ce qu'on est venu chercher en l'invitant. Ils n'ont pas voix
  // au chapitre, ils ont voix.
  // Seulement après MON oui : après un non ou un neutre, « Alice aussi »
  // dirait ce qu'Alice a voté (et à tort, « aussi »). Le vote reste aveugle.
  if (valeur !== 2) return
  const daccord = visibles.filter((v: any) => v.valeur === 2)
  if (!daccord.length) return
  retour.value = { prenom: p.l, qui: daccord.map((v: any) => v.pseudo) }
  setTimeout(() => { if (retour.value?.prenom === p.l) retour.value = null }, 2600)
}

async function basculerFavori() {
  // un seul chemin pour les gardes : celui de VueGroupe, partage avec
  // « Mes choix » et la recherche
  if (carte.value) await g.basculerFavori(carte.value.l)
}

/** Racine commune d'une famille : 70 % du début du slug, 4 lettres minimum. */
function racineDe(p: Prenom): string {
  return p.slug.slice(0, Math.max(4, Math.floor(p.slug.length * 0.7)))
}

/** Ce que « écarter la famille » va réellement balayer. */
function familleDe(p: Prenom): Prenom[] {
  const racine = racineDe(p)
  return dispoBrut.value.filter(x => x.slug.startsWith(racine)).slice(0, 25)
}

/** Le debut de prenom tel qu'il s'ecrit : « Maël » plutot que « mael ». */
function prefixeAffiche(p: Prenom, racine: string): string {
  let n = 0, i = 0
  for (; i < p.l.length && n < racine.length; i++) {
    if (/[a-z]/.test(sansAccent(p.l[i]!))) n++
  }
  return p.l.slice(0, i)
}

/**
 * Ce que la carte annonce sur son bouton « Non aux Maël… » : le debut de
 * prenom, et combien il en balaierait. Rien (null) quand il n'y a rien de plus
 * que ce prenom et ses graphies : un simple non suffit, le bouton disparait.
 */
function familleInfo(p: Prenom | null) {
  // Un prénom ajouté est une proposition précise : on lui répond, on ne
  // balaie pas avec lui les prénoms du catalogue qui commencent pareil. (Un
  // prénom proposé, lui, est une carte comme une autre : rien ne le distingue.)
  if (!p || p.ajout) return null
  const f = familleDe(p)
  const meme = new Set([p.l, ...(p.variantes ?? [])])
  if (!f.some(x => !meme.has(x.l))) return null
  const n = f.some(x => x.l === p.l) ? f.length : Math.min(25, f.length + 1)
  return { prefixe: prefixeAffiche(p, racineDe(p)), n }
}
const familleCarte = computed(() => familleInfo(carte.value))
const familleSuivante = computed(() => familleInfo(suivante.value))
const prefixeBalayage = ref('')

function demanderFamille() {
  const p = carte.value; if (!p) return
  racineBalayage = racineDe(p)
  prefixeBalayage.value = prefixeAffiche(p, racineBalayage)
  const famille = familleDe(p)
  // Un prénom épinglé hors des filtres n'est pas dans la pile : sans cet ajout,
  // on écartait toute sa famille sauf lui, et il restait affiché.
  familleAEcarter.value = famille.some(x => x.l === p.l) ? famille : [p, ...famille].slice(0, 25)
}
let racineBalayage = ''

// Un non sur vingt-cinq prénoms d'un coup, sans retour possible : ça se
// confirme, et en voyant la liste. Sinon on découvre trop tard ce qu'on a
// balayé.
async function confirmerFamille() {
  const cibles = familleAEcarter.value
  familleAEcarter.value = null
  if (!cibles?.length) return
  const avant = g.dejaVotes.value
  const s = new Set(avant)
  for (const c of cibles) s.add(c.l)
  g.dejaVotes.value = s
  // La racine part avec chaque vote : c'est elle qui permettra de remettre
  // exactement ce groupe-là, et pas un ensemble recalculé plus tard.
  const nouveaux = await Promise.all(cibles.map(c =>
    $fetch(`/api/groupes/${g.gid}/vote`,
      { method: 'POST', body: { prenom: c.l, valeur: 0, balayage: racineBalayage } })
      .then(() => !avant.has(c.l)).catch(() => false)))
  compterJuges(nouveaux.filter(Boolean).length)
}
</script>

<template>
  <div class="ecran">
    <div class="haut">
      <TeteListe class="titre" :onglet="$t('SectionTrier.onglet')" compact :info="contexte" />
      <!-- Une icone, comme la loupe : un entonnoir (les curseurs sont deja
           l'onglet « La liste »). Le point dit que des filtres sont actifs. -->
      <button type="button" class="loupe" :aria-label="filtresActifs ? $t('SectionTrier.filtresActifs') : $t('SectionTrier.filtres')"
              aria-haspopup="dialog" @click="g.ouvrirFiltres()">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 5.5h16l-6.3 7.3v5.7l-3.4 1.9v-7.6Z" />
        </svg>
        <i v-if="filtresActifs" class="point" aria-hidden="true" />
      </button>
      <!-- La recherche vit ici, sous la loupe : c'est pendant le tri qu'on
           pense au prénom entendu la veille, pas dans les réglages. -->
      <button type="button" class="loupe" :aria-label="$t('SectionTrier.chercher')"
              aria-haspopup="dialog" @click="rechercheOuverte = true">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.2" /><path d="m15.2 15.2 4.8 4.8" />
        </svg>
      </button>
    </div>

    <!-- La forme de l'ecran est connue d'avance : on la dessine tout de suite
         plutot que d'ecrire « Chargement… » au milieu du vide. Rien ne saute
         quand la premiere carte arrive. -->
    <div v-if="!g.pret.value && attente" class="zone" aria-busy="true">
      <div class="cartes">
        <article class="carte fiche fantome">
          <div class="ligne" style="justify-content:space-between">
            <Squelette l="62px" :h="24" :r="999" />
            <Squelette l="104px" :h="28" :r="999" :retard="0.06" />
          </div>
          <Squelette l="58%" :h="40" :r="12" :retard="0.1" />
          <Squelette l="44%" :h="14" :retard="0.14" />
          <div class="ligne" style="gap:6px">
            <Squelette l="88px" :h="24" :r="999" :retard="0.18" />
            <Squelette l="70px" :h="24" :r="999" :retard="0.22" />
          </div>
          <div class="ligne" style="gap:16px">
            <Squelette l="74px" :h="14" :retard="0.26" />
            <Squelette l="62px" :h="14" :retard="0.3" />
            <Squelette l="54px" :h="14" :retard="0.34" />
          </div>
          <div class="graphe">
            <Squelette l="100%" :h="78" :r="12" :retard="0.38" />
          </div>
        </article>
      </div>
      <div class="boutons">
        <Squelette v-for="i in 3" :key="i" l="62px" :h="62" :r="999" :retard="i * 0.08" />
      </div>
    </div>

    <div v-else-if="!g.pret.value" class="zone" />

    <template v-else>
      <div v-if="quotaAtteint && paye" class="vide">
        <Etincelles :taille="34" couleur="var(--peche)" />
        <h2>{{ $t('SectionTrier.assezTitre') }}</h2>
        <p>{{ $t('SectionTrier.assezTexte', { n: plafond }) }}</p>
        <button class="btn" @click="encore">{{ $t('SectionTrier.encore', { n: PAS_BONUS }) }}</button>
      </div>

      <!-- Le mur de la version gratuite. Il tombe apres le depart, donc
           quand il y a deja quelque chose a montrer : on le montre. Et on dit
           que demain ca repart — un mur definitif se quitte, il ne s'achete
           pas. -->
      <div v-else-if="quotaAtteint" class="vide">
        <Etincelles :taille="34" couleur="var(--peche)" />
        <h2>{{ $t('SectionTrier.toutTitre') }}</h2>
        <p v-if="departListeEpuise">
          {{ $t('SectionTrier.departListe', { liste: quotaServeur?.depart?.liste_limite ?? '', jour: quotaServeur?.limite_jour ?? '' }) }}
        </p>
        <p v-else>
          {{ $t('SectionTrier.departSoi', { depart: quotaServeur?.depart?.limite ?? '', jour: quotaServeur?.limite_jour ?? '' }) }}
        </p>
        <p style="margin:0">
          {{ $t(vente.ouverte ? 'SectionTrier.demainMatinGratuit' : 'SectionTrier.demainMatin', { n: quotaServeur?.limite_jour ?? '' }) }}
        </p>
        <!-- Seul, les « accords » ne sont que ses propres coups de cœur : la
             liste ci-dessous les dit mieux. -->
        <p v-if="nbAccords && !(seulIci && mesCoups.length)" class="bilan">
          <strong>{{ nbAccords }}</strong> {{ $t('SectionTrier.accordsDeja', { n: nbAccords }) }}
        </p>
        <div v-if="mesCoups.length" class="coups">
          <p class="mini doux" style="margin:0">{{ $t('SectionTrier.coupsTitre', { n: mesCoups.length }) }}</p>
          <ul class="puces">
            <li v-for="nom in mesCoups.slice(0, APERCU)" :key="nom">
              <button type="button" class="puce" @click="g.ouvrirFiche(nom)">{{ nom }}</button>
            </li>
            <li v-if="mesCoups.length > APERCU" class="mini doux plus">
              {{ $t('SectionTrier.coupsPlus', { n: mesCoups.length - APERCU }) }}
            </li>
          </ul>
        </div>
        <template v-if="seulIci">
          <p class="mini doux" style="margin:0">{{ $t('SectionTrier.murInviterTexte') }}</p>
          <button type="button" class="btn" :class="vente.ouverte ? 'btn-0' : 'btn-1'" @click="inviterOuvert = true">
            {{ $t('SectionTrier.murInviter') }}
          </button>
        </template>
        <p v-if="push.etat.value === 'actif'" class="mini doux" style="margin:0">
          {{ $t('SectionTrier.rappelActif') }}
        </p>
        <button v-else-if="push.etat.value === 'a-demander'" type="button" class="btn"
                @click="push.activer()">
          {{ $t('SectionTrier.rappelDemander') }}
        </button>
        <template v-if="vente.ouverte">
          <p class="mini doux" style="margin:0">
            {{ $t('SectionTrier.debloquerTexte', { prix: prixListe }) }}
          </p>
          <button v-if="!jObserve" class="btn btn-1" @click="g.ouvrirDebloquer()">{{ $t('SectionTrier.swipesIllimites', { prix: prixListe }) }}</button>
        </template>
        <!-- App Android : Google laisse DIRE où cela se débloque, sans lien
             ni bouton. App iOS : l'offre ci-dessus, par l'App Store — et rien
             du tout tant qu'elle n'est pas prête (voir useVente). -->
        <p v-else-if="vente.mention" class="mini doux mention-site" style="margin:0">
          {{ $t('SectionTrier.mentionSite') }}
        </p>
      </div>

      <div v-else-if="!carte" class="vide">
        <h2>{{ $t('SectionTrier.plusRienTitre') }}</h2>
        <p>{{ $t('SectionTrier.plusRienTexte') }}</p>
        <button class="btn" @click="g.ouvrirFiltres()">{{ $t('SectionTrier.elargir') }}</button>
      </div>

      <div v-else class="zone">
        <div class="cartes">
        <!-- La carte du fond est REMPLACEE, jamais renommee sur place : c'est
             la cle qui s'en charge. Le mode out-in a ete retire : mesure image
             par image, il creait un trou de ~90 ms sans aucune carte derriere,
             suivi d'un fondu de 340 ms. On voyait une carte se materialiser la
             ou elle aurait du etre deja posee. -->
        <!-- Rien derriere la derniere carte du jour : on ne montre pas un
             prenom qu'on ne pourra pas juger (voir dernierGeste). -->
        <Transition name="fond">
          <article v-if="suivante && !dernierGeste" :key="suivante.l" class="carte fiche derriere"
                   :class="{ monte: envol, sec: echange }">
            <ContenuCarte :p="suivante" :interactif="false" :famille="familleSuivante" />
          </article>
        </Transition>

        <Transition :name="echange ? 'reprise' : 'neuve'">
        <article :key="carte.l" class="carte fiche" :style="style"
                 @pointerdown="debut" @pointermove="bouge"
                 @pointerup="fin" @pointercancel="fin">
          <div v-if="intention" class="verdict" :class="intention">
            <Etincelles v-if="intention === 'oui'" :taille="16" />
            {{ $t(`SectionTrier.${intention}`) }}
          </div>

          <ContenuCarte :p="carte" :famille="familleCarte" :deja-dit="dejaDit"
                        @fiche="g.ouvrirFiche(carte.l)" @graphies="graphiesDe = carte"
                        @tempete="tempeteDe = carte"
                        @favori="basculerFavori" @famille="demanderFamille"
                        @veto="demanderVeto" />
        </article>
        </Transition>
        </div>

        <p class="sr-only" aria-live="polite" aria-atomic="true">{{ annonce }}</p>
        <div class="boutons">
          <button type="button" class="rond non" :aria-label="$t('SectionTrier.nonA', { nom: carte.l })"
                  aria-keyshortcuts="ArrowLeft" @click="voter(0)">
            <span aria-hidden="true">✕</span>
          </button>
          <button type="button" class="rond neutre" :aria-label="$t('SectionTrier.neutrePour', { nom: carte.l })"
                  aria-keyshortcuts="ArrowDown" @click="voter(1)">
            <span aria-hidden="true">~</span>
          </button>
          <button type="button" class="rond oui" :aria-label="$t('SectionTrier.ouiA', { nom: carte.l })"
                  aria-keyshortcuts="ArrowRight" @click="voter(2)">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 21.2s-8.4-5-8.4-11A5 5 0 0 1 12 7.1a5 5 0 0 1 8.4 3.1c0 6-8.4 11-8.4 11Z" />
            </svg>
          </button>
        </div>
      </div>
    </template>

    <Transition name="fondu">
      <div v-if="bascule" class="retour carte" role="status">
        <span class="mini">
          {{ $t(vente.ouverte ? 'SectionTrier.basculeVente' : 'SectionTrier.bascule', { n: quotaServeur?.limite_jour ?? '' }) }}
        </span>
      </div>
    </Transition>

    <Transition name="fondu">
      <div v-if="info" class="retour carte" role="status">
        <span class="mini">{{ info }}</span>
      </div>
    </Transition>

    <Transition name="fondu">
      <div v-if="retour" class="retour carte" role="status">
        <Etincelles :taille="16" couleur="var(--peche)" une />
        <strong>{{ retour.prenom }}</strong>
        <span class="mini doux">
          {{ $t('SectionTrier.aussi', { noms: retour.qui.join(', ') }) }}
        </span>
      </div>
    </Transition>

    <FeuilleEcarter v-if="vetoPour" :prenom="vetoPour.l" @fermer="vetoPour = null" />

    <FeuilleRecherche v-if="rechercheOuverte" @fermer="rechercheOuverte = false"
                      @choisir="epinglerChoisi" />

    <FeuilleGraphies v-if="graphiesDe" :p="graphiesDe" @fermer="graphiesDe = null" />

    <FeuilleTempete v-if="tempeteDe" :p="tempeteDe" @fermer="tempeteDe = null" />

    <FeuilleInviter v-if="inviterOuvert" @fermer="inviterOuvert = false" />

    <FeuilleRappel v-if="rappelOuvert" :jour="quotaServeur?.limite_jour ?? ''" @fermer="rappelOuvert = false" />


    <Transition name="confirme">
    <div v-if="familleAEcarter" class="voile-confirme" @click.self="familleAEcarter = null">
      <div ref="boiteFamille" class="carte pile confirme" role="alertdialog" aria-modal="true"
           aria-labelledby="titre-famille" aria-describedby="texte-famille" tabindex="-1">
        <h2 id="titre-famille">{{ $t('SectionTrier.familleTitre', { prefixe: prefixeBalayage }) }}</h2>
        <p id="texte-famille" class="mini doux" style="margin:0">
          {{ $t('SectionTrier.familleTexte', { n: familleAEcarter.length, prefixe: prefixeBalayage }) }}
        </p>
        <div class="ligne noms">
          <span v-for="f in familleAEcarter" :key="f.l" class="puce">{{ f.l }}</span>
        </div>
        <div class="ligne" style="gap:8px">
          <button class="btn btn-1" style="flex:1" @click="confirmerFamille">
            {{ $t('SectionTrier.nonAuxN', { n: familleAEcarter.length }) }}
          </button>
          <button class="btn btn-0 doux" @click="familleAEcarter = null">{{ $t('SectionTrier.annuler') }}</button>
        </div>
      </div>
    </div>
    </Transition>
  </div>
</template>

<style scoped>
.confirme:focus { outline: none; }
.coups { display: grid; gap: 8px; justify-items: center; }
.puces { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
.puce { font: inherit; font-weight: 600; padding: 6px 12px; min-height: 36px; border-radius: var(--pastille);
        border: 1px solid var(--trait); background: var(--carte); color: var(--texte); cursor: pointer; }
.puces .plus { align-self: center; }
.bilan { margin: 0; padding: 8px 14px; border-radius: var(--pastille);
  background: color-mix(in srgb, var(--menthe) 45%, var(--carte)); color: var(--texte); }
.ecran { display: flex; flex-direction: column; gap: 12px; height: 100%; min-height: 340px; }
.haut { display: flex; align-items: center; gap: 8px; }
.haut .titre { flex: 1; min-width: 0; }

.zone { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.cartes { position: relative; display: flex; flex: 1; min-height: 0; }

/* Les cartes se superposent TOUJOURS.
   La carte active etait en `position: relative`. Pendant le remplacement, la
   sortante et l'entrante sont toutes les deux dans le DOM : deux elements en
   flux dans une ligne flex, donc chacun la moitie de la largeur. On voyait
   l'ecran se couper en deux avec deux prenoms differents.
   `.neuve-leave-active` essayait bien de passer la sortante en absolu, mais
   `.cartes > .fiche:not(.derriere)` est plus specifique et gagnait. Plutot
   que de surencherir en specificite, on sort les deux du flux. */
.cartes > .fiche { position: absolute; inset: 0; }
.cartes > .fiche:not(.derriere) { z-index: 1; }

/* La carte suivante arrive : elle grandit depuis l'etat de la pile, elle ne
   surgit pas de nulle part. La sortante s'efface — apres un vote elle est
   deja partie au loin, mais pas quand la pile change pour une autre raison. */
/* « reprise » n'a volontairement aucune regle : la carte etait deja affichee
   en grand derriere, elle prend simplement sa place, sans re-arriver. */
.neuve-enter-active { transition: transform .3s cubic-bezier(.2,.9,.3,1), opacity .26s ease-out; }
.neuve-enter-from { transform: scale(.94) translateY(16px); opacity: .25; }
.neuve-leave-active { z-index: 2; transition: opacity .2s ease-in; }
.neuve-leave-to { opacity: 0; }
.fiche { touch-action: none; user-select: none; position: relative; flex: 1;
  display: flex; flex-direction: column; gap: 11px; min-height: 300px; }
.fiche.derriere { position: absolute; inset: 0; z-index: 0;
  transform: scale(.94) translateY(16px); opacity: .4; pointer-events: none;
  transition: transform .34s cubic-bezier(.2,.9,.3,1), opacity .34s; }
.fiche.derriere.monte { transform: scale(1) translateY(0); opacity: 1; }
/* la nouvelle carte de fond monte depuis rien ; l'ancienne s'efface d'un coup,
   la carte de devant occupe deja exactement sa place */
.fiche.derriere.fond-enter-from { opacity: 0; }
.fiche.derriere.fond-leave-active { opacity: 0; transition: none; }
/* Au moment d'un vote, la carte promue prend la place de devant et la suivante
   etait DEJA dans la pile : elle ne se materialise pas, elle est la. Un fondu
   ici se lit comme un chargement. Il garde tout son sens quand la pile change
   pour une autre raison : un filtre, un prenom remis en jeu. */
.fiche.derriere.sec { transition: none; }
.fiche.derriere.sec.fond-enter-from { opacity: .4; }


.verdict { position: absolute; top: 14px; left: 50%; translate: -50% 0; padding: 7px 20px;
  border-radius: var(--pastille); font-weight: 800; letter-spacing: .02em; z-index: 2;
  color: #fff; display: flex; align-items: center; gap: 7px; }
.verdict.oui { background: var(--oui); }
.verdict.non { background: var(--non); }
.verdict.neutre { background: var(--neutre); }

.boutons { display: flex; justify-content: center; gap: 20px; margin: 18px 0 4px; flex: none; }
.fantome { display: flex; flex-direction: column; gap: 12px; touch-action: auto; }
.rond { width: 62px; height: 62px; border-radius: 50%; font-size: 1.4rem; display: grid;
  place-items: center; border: 1px solid var(--trait); background: var(--carte);
  box-shadow: var(--ombre); cursor: pointer; transition: transform .08s; }
.rond:active { transform: scale(.93); }
.rond.non { color: var(--non); } .rond.oui { color: var(--oui); } .rond.neutre { color: var(--neutre); }
.rond svg { width: 30px; height: 30px; }

/* Un bandeau d'information ne doit jamais bloquer le tri : il passe
   par-dessus les boutons de vote, donc il laisse passer le doigt. */
.retour { position: fixed; left: 16px; right: 16px; bottom: calc(86px + env(safe-area-inset-bottom)); max-width: 528px;
  margin-inline: auto;
  margin: 0 auto; display: flex; gap: 12px; align-items: center; padding: 10px 14px;
  z-index: 30; flex-wrap: wrap; pointer-events: none; }
.fondu-enter-active, .fondu-leave-active { transition: opacity .25s, translate .25s; }
.fondu-enter-from, .fondu-leave-to { opacity: 0; translate: 0 8px; }


.voile-confirme { position: fixed; inset: 0; z-index: 65; background-color: rgba(26,35,78,.42);
  backdrop-filter: blur(3px); display: flex; align-items: flex-end;
  justify-content: center; padding: 16px; }
.confirme { width: 100%; max-width: 520px; margin-bottom: calc(8px + env(safe-area-inset-bottom)); }
/* Elle arrive et repart : sans transition de sortie, elle disparaissait d'un
   coup a « Annuler », comme un plantage. */
.confirme-enter-active, .confirme-leave-active { transition: background-color .22s ease, backdrop-filter .22s ease; }
.confirme-enter-from, .confirme-leave-to { background-color: transparent; backdrop-filter: blur(0); }
.confirme-enter-active .confirme { transition: transform .22s cubic-bezier(.2,.8,.3,1), opacity .22s ease; }
.confirme-leave-active .confirme { transition: transform .2s cubic-bezier(.5,0,.9,.55), opacity .2s ease; }
.confirme-enter-from .confirme, .confirme-leave-to .confirme { transform: translateY(24px); opacity: 0; }
.loupe { flex: none; width: 38px; height: 38px; margin-right: -6px; border: 0; border-radius: 50%;
  background: none; color: var(--texte); display: grid; place-items: center; cursor: pointer; }
.loupe:active { background: var(--carte); }
.loupe svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 2.4;
  stroke-linecap: round; stroke-linejoin: round; }
.loupe { position: relative; }
.loupe .point { position: absolute; top: 7px; right: 6px; width: 8px; height: 8px; border-radius: 50%;
  background: var(--peche); box-shadow: 0 0 0 2px var(--fond); }
.noms { flex-wrap: wrap; gap: 6px; max-height: 148px; overflow-y: auto; }
</style>
