<script setup lang="ts">
import { chargerCatalogue, filtrer, filtresParDefaut, PAYS_DEFAUT, type Prenom, type Filtres }
  from '~/composables/useCatalogue'
import { appliquerPays, chargerPays } from '~/composables/usePays'
import { marquerListeCourante } from '~/composables/useListeCourante'
import { CLE_GROUPE, type EtatGroupe, type EntreeDejaPris, type StatutPaiement } from '~/composables/etatGroupe'
import { t } from '~/composables/useLangue'
import { ficheAjoutee, type EntreeAjout } from '~/composables/useAjouts'

const props = defineProps<{ depart?: string; segmentDepart?: string }>()

/**
 * Trois onglets dans la liste, plus une porte de sortie.
 *
 * La barre du bas n'existe QUE dans une liste : c'est ce qui dit qu'on y est.
 * Hors liste, sur l'accueil, il n'y a pas de barre — donc pas d'ambiguite sur
 * ce que reglent les reglages. Accueil n'est pas un quatrieme onglet mais un
 * bouton qui sort : dupliquer l'accueil en volet donnait deux pages identiques
 * dont une seule portait la barre, et personne ne savait laquelle etait quoi.
 *
 * Communs, Duels et Top etaient trois onglets alors qu'ils forment un seul
 * geste. Ils sont devenus les volets de Classement, ou duels et classement
 * pondere ont depuis cede la place a « A revoir » et « Mes choix ».
 *
 * « La liste » plutot que « Parametres » : ces reglages-la sont ceux de CETTE
 * liste. Ce qui concerne le compte vit sur l'accueil, sous son propre nom.
 */
const ONGLETS = [{ id: 'swipe' }, { id: 'classement' }, { id: 'reglages' }]
/** Le nom affiché d'un onglet (app/textes/VueGroupe). */
const nomOnglet = (i: number) => ONGLETS[i] ? t(`VueGroupe.onglet_${ONGLETS[i]!.id}`) : ''

const gid = useRoute().params.id as string
const pager = ref<HTMLElement>()
const index = ref(Math.max(0, ONGLETS.findIndex(o => o.id === (props.depart ?? 'swipe'))))
const vues = ref<Set<number>>(new Set([index.value]))
const segment = ref(props.segmentDepart ?? 'communs')

/**
 * CE QUI EST GROS NE SE REMPLACE QUE D'UN BLOC (`shallowRef`).
 *
 * Le catalogue, les votes, les prénoms déjà jugés : des milliers d'entrées,
 * lues à chaque geste par les filtres, le tri et les volets du classement. Un
 * `ref` les rend réactives en profondeur — chaque lecture d'un champ passe
 * par Vue, qui note qui lit quoi. C'était l'essentiel du quart de seconde
 * que coûtait chaque vote. Or on n'en modifie jamais un morceau : on remplace
 * le tableau ou l'ensemble entier (`x.value = nouveau`), et c'est tout ce
 * que `shallowRef` surveille.
 *
 * La règle qui va avec : NE JAMAIS modifier sur place (`.push`, `.add`,
 * `v.valeur = …`) ce qui est ici — l'écran ne le verrait pas. `etat` et
 * `communs` restent des `ref` : ils sont petits, et deux endroits y changent
 * un champ sur place (le compte de « Qui en est », les commentaires).
 */
const etat = ref<any>(null)
const catalogue = shallowRef<Prenom[]>([])
/** Le catalogue seul (INSEE + prénoms d'ailleurs francophones) ; `catalogue`
 *  y ajoute les prénoms des pays choisis par la liste (usePays). */
const base = shallowRef<Prenom[]>([])
const origines = shallowRef<string[]>([])
const filtres = ref<Filtres>(filtresParDefaut())
const dejaVotes = shallowRef<Set<string>>(new Set())
const aimes = shallowRef<Prenom[]>([])
/** Les prénoms bloqués en secret, par qui que ce soit (graphies comprises) :
 *  le serveur ne dit pas qui. */
const vetosSecrets = shallowRef<Set<string>>(new Set())
const mesVetos = ref<{ prenom: string; motif: string | null; variantes: string[] }[]>([])
const dejaPris = ref<EntreeDejaPris[]>([])
/** Chaque graphie d'un prénom déjà pris → son entrée. */
const parDejaPris = computed(() => {
  const m = new Map<string, EntreeDejaPris>()
  for (const d of dejaPris.value) {
    m.set(d.prenom, d)
    for (const v of d.variantes) m.set(v, d)
  }
  return m
})
/** Tout ce qui est retiré du jeu, pour tout le monde : blocages secrets et
 *  déjà pris. C'est ce qui sort de la pile, des accords et de « À revoir ». */
const vetos = computed(() => new Set([...vetosSecrets.value, ...parDejaPris.value.keys()]))
const favoris = shallowRef<Set<string>>(new Set())
const communs = ref<any[]>([])
const votes = shallowRef<any[]>([])
const pret = ref(false)
const fiche = ref<Prenom | null>(null)
// Le panneau de filtres vit ici, pas dans l'onglet de tri : on doit pouvoir
// l'ouvrir aussi depuis les reglages de la liste.
const filtresOuverts = ref(false)

const parNomCatalogue = computed(() => new Map(catalogue.value.map(p => [p.l, p])))

/**
 * Les prénoms que la liste a ajoutés hors du catalogue (ajouts.post.ts), tels
 * que le serveur les donne, puis en fiches (useAjouts). Un prénom entré au
 * catalogue depuis — un nouveau millésime de l'INSEE — y reprend sa vraie
 * fiche : le catalogue gagne toujours.
 */
const entreesAjouts = shallowRef<EntreeAjout[]>([])
/** L'instant du dernier chargement de la liste (voir auRetourSurApp). */
let chargeLe = 0
const ajouts = computed(() => {
  const c = parNomCatalogue.value
  return entreesAjouts.value.filter(a => !c.has(a.prenom)).map(ficheAjoutee)
})
/** Toute fiche par son nom : le catalogue, et les prénoms ajoutés. */
const parNom = computed(() => {
  if (!ajouts.value.length) return parNomCatalogue.value
  const m = new Map(parNomCatalogue.value)
  for (const p of ajouts.value) m.set(p.l, p)
  return m
})

/** Ce que la liste met en tête de pile, dans l'ordre où c'est arrivé :
 *  prénoms ajoutés et prénoms proposés (proposer), chacun avec sa fiche —
 *  celle du catalogue pour un prénom qui y est. */
const enTete = computed(() => {
  const c = parNomCatalogue.value
  return entreesAjouts.value.map(a => c.get(a.prenom) ?? ficheAjoutee(a))
})

/** Des prénoms que l'autre parent a déjà jugés et pas moi, oui et non mêlés,
 *  sans dire lesquels : la pile en glisse un de temps en temps (SectionTrier).
 *  Rien ne l'attend : sans lui, la pile est celle d'avant. */
const melange = shallowRef<string[]>([])
async function rechargerMelange() {
  const decideurs = (etat.value?.membres ?? []).filter((m: any) => m.role !== 'observateur')
  if (decideurs.length < 2 || etat.value?.moi?.role === 'observateur') { melange.value = []; return }
  const r = await $fetch<{ prenoms: string[] }>(`/api/groupes/${gid}/melange`).catch(() => null)
  if (r) melange.value = r.prenoms
}

async function rechargerCommuns() {
  communs.value = reunirCommuns(await $fetch<any[]>(`/api/groupes/${gid}/communs`).catch(() => []))
}

/**
 * Un accord par SON (utils/reunirSons) : Elya et ses onze autres graphies ne
 * font qu'une ligne ; `memes` garde les autres. La porte celle qui a un
 * commentaire, sinon celle qu'on a rangée, sinon la plus donnée. Rejouable sur
 * une liste déjà réunie : le catalogue peut arriver après les accords.
 */
function reunirCommuns(liste: any[]): any[] {
  const plate = liste.flatMap((c: any) => [c, ...(c.memes ?? [])])
  const poids = (c: any) => [c.nb_commentaires > 0 ? 1 : 0, c.nouveau ? 0 : 1, parNom.value.get(c.prenom)?.poids ?? 0]
  const prefere = (a: any, b: any) => {
    const x = poids(a), y = poids(b), i = x.findIndex((v, k) => v !== y[k])
    return i >= 0 && x[i]! > y[i]!
  }
  return reunirSons(plate, nom => parNom.value.get(nom)?.gp, prefere)
    .map(({ tete, memes }) => { tete.memes = memes; return tete })
}
/** Ce son est-il un accord, sous une graphie ou une autre ? */
const estCommun = (nom: string) => communs.value.some((c: any) =>
  c.prenom === nom || c.memes?.some((m: any) => m.prenom === nom))

async function rechargerVotes() {
  const r = await $fetch<any>(`/api/groupes/${gid}/votes`).catch(() => null)
  votes.value = r?.votes ?? []
}

/**
 * Changer mon vote depuis n'importe quel ecran — le tri, « A revoir », « Mes
 * choix ». Un seul chemin : la regle du balayage et celle du vote aveugle sont
 * cote serveur, on ne les rejoue pas ici.
 *
 * Renvoie vrai si ce vote vient de FAIRE un accord. C'est lu ici, sur l'état
 * de la liste, et non depuis l'écran qui a voté : un volet qu'on a quitté
 * avant la réponse ne suit plus les accords (EnVeille), il comparerait deux
 * fois la même liste.
 */
async function voter(prenom: string, valeur: 0 | 1 | 2) {
  const etait = estCommun(prenom)
  // Ses autres graphies, si je les ai déjà jugées, suivent ce changement
  // d'avis (le serveur ne touche pas à celles jugées une par une).
  const variantes = graphiesDe(prenom).filter(n => dejaVotes.value.has(n))
  await $fetch(`/api/groupes/${gid}/vote`, { method: 'POST', body: { prenom, valeur, variantes } })
  const s = new Set(dejaVotes.value); s.add(prenom); dejaVotes.value = s
  if (valeur === 0) retirerProposition(prenom).catch(() => null)
  await Promise.all([rechargerVotes(), rechargerCommuns()])
  return !etait && estCommun(prenom)
}

/**
 * Les autres graphies d'un prénom — TOUTES, filtres ignorés : un prénom
 * retiré du jeu l'est quelle que soit son orthographe, y compris celles que
 * les filtres cachent aujourd'hui et montreront demain.
 */
function graphiesDe(prenom: string): string[] {
  return parNom.value.get(prenom)?.variantes ?? []
}

/** Bloquer en secret : compte, et invisible pour les autres. */
async function poserVeto(prenom: string, motif?: string) {
  const variantes = graphiesDe(prenom)
  await $fetch(`/api/groupes/${gid}/veto`, { method: 'POST', body: { prenom, motif, variantes } })
  vetosSecrets.value = new Set([...vetosSecrets.value, prenom, ...variantes])
  await Promise.all([recharger(), rechargerCommuns()])
}

async function retirerVeto(prenom: string) {
  await $fetch(`/api/groupes/${gid}/veto?prenom=${encodeURIComponent(prenom)}`,
    { method: 'DELETE' })
  const v = mesVetos.value.find(x => x.prenom === prenom)
  const s = new Set(vetosSecrets.value)
  for (const n of [prenom, ...(v?.variantes ?? [])]) s.delete(n)
  vetosSecrets.value = s
  await Promise.all([recharger(), rechargerCommuns()])
}

/**
 * « Déjà pris » : retiré pour toute la liste, et dit — sans quota.
 *
 * Fini dès que le serveur a dit oui : la liste locale suit tout de suite, et
 * le rechargement (accords, pile) se fait derrière. On en tape souvent
 * plusieurs d'affilée ; attendre le rechargement laissait le champ plein une
 * demi-seconde, et le prénom suivant s'écrivait par-dessus.
 */
async function ajouterDejaPris(prenom: string, motif?: string) {
  const variantes = graphiesDe(prenom)
  await $fetch(`/api/groupes/${gid}/deja-pris`, { method: 'POST', body: { prenom, motif, variantes } })
  const moi = etat.value?.membres?.find((m: any) => m.user_id === etat.value?.moi?.user_id)
  dejaPris.value = [...dejaPris.value,
    { prenom, variantes, motif: motif ?? null, auteur: moi?.pseudo ?? null, mien: true }]
  Promise.all([recharger(), rechargerCommuns()]).catch(() => null)
}

async function retirerDejaPris(prenom: string) {
  await $fetch(`/api/groupes/${gid}/deja-pris?prenom=${encodeURIComponent(prenom)}`,
    { method: 'DELETE' })
  dejaPris.value = dejaPris.value.filter(d => d.prenom !== prenom)
  Promise.all([recharger(), rechargerCommuns()]).catch(() => null)
}

/**
 * Ajouter un prénom hors catalogue : une carte de plus, pour toute la liste.
 * La liste locale suit dès que le serveur a dit oui — la recherche épingle la
 * carte juste après, elle doit déjà la connaître. Déjà là (ajouté par l'autre
 * entre-temps) : on relit la liste, pour l'avoir avec son auteur et son mot.
 */
async function ajouterPrenom(prenom: string, mot?: string): Promise<string> {
  const r = await $fetch<{ prenom: string; deja?: boolean }>(`/api/groupes/${gid}/ajouts`,
    { method: 'POST', body: { prenom, mot } })
  if (!entreesAjouts.value.some(a => a.prenom === r.prenom)) {
    if (r.deja) await recharger()
    else {
      const moi = etat.value?.membres?.find((m: any) => m.user_id === etat.value?.moi?.user_id)
      entreesAjouts.value = [...entreesAjouts.value, { prenom: r.prenom, mot: mot?.trim() || null,
        auteur: moi?.pseudo ?? null, mien: true, ajoute_le: new Date().toISOString() }]
      recharger().catch(() => null)
    }
  }
  return r.prenom
}

/** Le retirer : ce que j'y avais mis (vote, favori…) part avec, côté serveur. */
async function retirerAjout(prenom: string) {
  await $fetch(`/api/groupes/${gid}/ajouts?prenom=${encodeURIComponent(prenom)}`, { method: 'DELETE' })
  entreesAjouts.value = entreesAjouts.value.filter(a => a.prenom !== prenom)
  await Promise.all([recharger(), rechargerCommuns()])
}

/**
 * PROPOSER UN PRÉNOM CHERCHÉ PUIS AIMÉ.
 *
 * Paul cherche Bernadette, la met en première carte et dit oui. Sans rien de
 * plus, Alice ne la verrait jamais si les filtres l'écartent (les « très
 * rares » le sont), et au bout de milliers de cartes s'ils la laissent passer
 * — le tri suit la fréquence, puis les goûts d'Alice, pas ceux de Paul. Un
 * prénom qu'on est allé chercher exprès mérite mieux : il est proposé — en
 * tête de la pile des autres, et c'est tout. (D'abord pour les seuls prénoms
 * hors des filtres ; Greg, le 16/10 : « oui, fais-le remonter » aussi dans
 * les filtres.)
 *
 * Seulement quand c'est utile, et sans surprise :
 *  - après un « oui » ou un « pourquoi pas » sur la carte épinglée par la
 *    recherche ou par l'adresse (SectionTrier) : un prénom cherché exprès.
 *    Pas un « non » — on ne pousse pas chez les autres ce qu'on écarte. Pas
 *    un vote changé dans « Mes choix » : une liste passée des garçons aux
 *    filles ne doit pas voir revenir les garçons qu'on y avait aimés ;
 *  - par un décideur (un observateur ne remplit pas la pile des autres),
 *    une écriture que l'ajout garderait telle quelle (ecrireAjout), un
 *    prénom pas encore en tête ; et pas si tous les autres décideurs l'ont
 *    déjà jugé (`jugeParTous`, que le vote vient d'apprendre). Une liste où
 *    l'on est encore seul le garde pour ceux qui viendront.
 * Une autre graphie du même son dans la pile (Roze, et Rose) ne l'empêche
 * pas : c'est celle-ci qu'on aime. La carte proposée emporte les graphies
 * de la pile (SectionTrier) — un son, une carte.
 *
 * SANS LE DIRE, ni à l'un ni à l'autre (Greg, 16/10) : ni « proposé par
 * Paul » sur la carte d'Alice, ni notification, ni message à Paul. Le dire,
 * ce serait dire à Alice que Paul l'aime avant qu'elle ait jugé — la fin du
 * vote à l'aveugle ; le serveur ne lui en dit pas l'auteur (index.get.ts).
 * Seul un prénom CRÉÉ se signe : sa carte n'a rien d'autre à montrer. Rend
 * vrai si le prénom vient d'être proposé.
 */
async function proposer(prenom: string, jugeParTous = false): Promise<boolean> {
  if (jugeParTous || etat.value?.moi?.role === 'observateur') return false
  const p = parNomCatalogue.value.get(prenom)
  // Quelques lignes des fichiers de pays (« A », des macrons perdus) ne sont
  // pas des prénoms qu'on peut ajouter : réécrites, elles feraient une autre
  // carte que celle qu'on vient de juger.
  if (!p || ecrireAjout(prenom) !== prenom) return false
  if (entreesAjouts.value.some(a => memeAjout(a.prenom, prenom))) return false
  const r = await $fetch<{ prenom: string; deja?: boolean }>(`/api/groupes/${gid}/ajouts`,
    { method: 'POST', body: { prenom, propose: true } })
  // Déjà là (l'autre l'a proposé au même instant) : la liste relue le dira.
  if (r.deja) { await recharger(); return false }
  const moi = etat.value?.membres?.find((m: any) => m.user_id === etat.value?.moi?.user_id)
  entreesAjouts.value = [...entreesAjouts.value, { prenom: r.prenom, mot: null, auteur: moi?.pseudo ?? null,
    mien: true, ajoute_le: new Date().toISOString(), propose: true }]
  return true
}

/**
 * Retirer ma proposition : j'ai changé d'avis (un « non », voir `voter`).
 * Elle était née d'un oui ; un non la reprend — tant que personne d'autre ne
 * l'a jugée, sinon le serveur refuse (409) et elle reste : elle est à la
 * liste. Le prénom, lui, reste au catalogue, avec mon vote (ajouts.delete.ts,
 * qui le sait par la ligne : `propose`).
 */
async function retirerProposition(prenom: string) {
  if (!entreesAjouts.value.some(a => a.prenom === prenom && a.propose && a.mien)) return
  await $fetch(`/api/groupes/${gid}/ajouts?prenom=${encodeURIComponent(prenom)}`, { method: 'DELETE' })
  entreesAjouts.value = entreesAjouts.value.filter(a => a.prenom !== prenom)
}

async function basculerFavori(prenom: string) {
  const actif = !favoris.value.has(prenom)
  const s = new Set(favoris.value)
  actif ? s.add(prenom) : s.delete(prenom)
  favoris.value = s
  await $fetch(`/api/groupes/${gid}/favori`, { method: 'POST', body: { prenom, actif } })
    .catch(() => null)
}

async function recharger() {
  const [e] = await Promise.all([
    $fetch<any>(`/api/groupes/${gid}`),
    rechargerVotes(),
    rechargerCommuns()
  ])
  etat.value = e
  if (e.groupe.filtres && Object.keys(e.groupe.filtres).length) {
    // `recherche` n'est plus un filtre qu'on peut voir ni changer (la loupe
    // l'a remplace) : un mot reste enregistre viderait la pile sans qu'on
    // sache pourquoi. On l'oublie.
    filtres.value = { ...filtresParDefaut(), ...e.groupe.filtres, recherche: '' }
  }
  vetosSecrets.value = new Set(e.vetos)
  mesVetos.value = e.mes_vetos ?? []
  dejaPris.value = e.deja_pris ?? []
  favoris.value = new Set(e.mes_favoris)
  // Avant les oui ci-dessous : un oui à un prénom ajouté se retrouve par
  // `parNom`. Remplacé seulement s'il a changé — tout ce qui lit `parNom` se
  // referait pour rien à chaque rechargement.
  const lus: EntreeAjout[] = e.ajouts ?? []
  if (JSON.stringify(lus) !== JSON.stringify(entreesAjouts.value)) entreesAjouts.value = lus
  chargeLe = Date.now()

  remapperAimes()
  rechargerMelange()
}

function remapperAimes() {
  const moiId = etat.value?.moi?.user_id
  if (!moiId) return
  const miens = votes.value.filter((v: any) => v.user_id === moiId)
  dejaVotes.value = new Set(miens.map((v: any) => v.prenom))
  aimes.value = miens.filter((v: any) => v.valeur === 2)
    .map((v: any) => parNom.value.get(v.prenom)!).filter(Boolean)
}

/**
 * Les pays de la liste : leurs fichiers, leurs prénoms, et les chiffres
 * communs qui font la pile et la carte (usePays). Rejoué quand ils changent.
 */
let selectionEnCours = 0
async function appliquerSelection() {
  if (!base.value.length) return
  const codes = filtres.value.pays?.length ? [...filtres.value.pays] : [...PAYS_DEFAUT]
  const n = ++selectionEnCours
  const liste = await chargerPays(base.value, codes).catch(() => base.value)
  if (n !== selectionEnCours) return
  appliquerPays(liste, codes)
  catalogue.value = [...liste]
  communs.value = reunirCommuns(communs.value)
  remapperAimes()
}
watch(() => (filtres.value.pays ?? []).join(','), () => { appliquerSelection() })

function ouvrirFiche(nom: string) {
  fiche.value = parNom.value.get(nom) ?? null
}

function ouvrirFiltres() { filtresOuverts.value = true }

/**
 * L'offre se voit depuis trois endroits (le tri, les reglages, la fiche) et
 * ne doit exister qu'une fois. Ouvrir l'offre ferme la fiche : on quitte la
 * question « ce prenom » pour la question « cette liste », et empiler deux
 * feuilles ne laisse plus rien fermer au doigt.
 */
const debloquerOuvert = ref(false)
// Là où l'offre n'existe pas (useVente) : les écrans ne la proposent pas,
// et ce verrou vaut pour celui qu'on aurait oublié.
const vente = useVente()
function ouvrirDebloquer() {
  if (!vente.ouverte) return
  // Le bandeau d'un achat précédent (« la confirmation tarde ») flotte
  // au-dessus du pied de la feuille : resté là, il couvrirait son bouton.
  confirmation.value = null
  fiche.value = null; debloquerOuvert.value = true
}

/**
 * LA FÊTE D'UN ACCORD EST TENUE PAR LA LISTE, pas par l'écran qui l'a faite.
 *
 * Elle s'ouvre quand le serveur a répondu : un tiers de seconde après le
 * geste au mieux, plusieurs sur un réseau de téléphone. Entre-temps on a pu
 * changer d'onglet ou de volet. Rangée dans le tri et dans « À revoir »,
 * elle s'ouvrait alors dans un écran qu'on ne regardait plus : dessinée
 * par-dessus tout mais inerte (un onglet de côté l'est), ou pas dessinée du
 * tout (un volet replié). Et comme un dialogue rend inerte tout ce qui n'est
 * pas lui, plus rien ne répondait — il fallait recharger la page.
 *
 * Ici, au-dessus des onglets, elle arrive où l'on est (essai-fete).
 */
const fete = ref<{ prenom: string; avec: string[]; revoir: boolean } | null>(null)
function feter(prenom: string, avec: string[], revoir = true) {
  fete.value = { prenom, avec, revoir }
}

/** « Continuer à trier » : c'est là, l'accord fêté, qu'une note se demande. */
function finirFete() {
  fete.value = null
  proposerAvis(communs.value.length)
}

/** Combien de prénoms passent les filtres en cours — affiché dans le panneau. */
const nbFiltres = computed(() =>
  catalogue.value.length ? filtrer(catalogue.value, filtres.value).length : 0)

/** Combien de prénoms la bascule « très rares » ouvrirait, filtres en cours
 *  mis à part elle. On l'annonce : « + 4 210 » veut dire quelque chose,
 *  « inclure les rares » ne veut rien dire. */
const nbRares = computed(() => {
  if (!catalogue.value.length) return 0
  const f = filtres.value
  return filtrer(catalogue.value, { ...f, inclure_rares: true }).length
       - filtrer(catalogue.value, { ...f, inclure_rares: false }).length
})

async function fermerFiltres() {
  filtresOuverts.value = false
  await $fetch(`/api/groupes/${gid}/filtres`,
    { method: 'PUT', body: filtres.value }).catch(() => null)
}

function allerA(onglet: string, seg?: string) {
  if (onglet === 'accueil') { navigateTo('/'); return }
  // Les anciens noms d'onglets restent valides : ils designent maintenant un
  // volet de Classement. Un lien ou un bouton d'avant n'a pas a le savoir.
  // « duels » et « top » n'existent plus : les anciens noms ouvrent le volet
  // qui a pris leur place, pour qu'aucun lien deja partage ne tombe a cote.
  const volets: Record<string, string> =
    { communs: 'communs', duels: 'revoir', revoir: 'revoir', choix: 'choix', top: 'communs' }
  let cible = onglet
  if (volets[onglet]) { cible = 'classement'; seg = volets[onglet] }
  if (onglet === 'groupe') cible = 'reglages'
  if (seg) segment.value = seg
  const i = ONGLETS.findIndex(o => o.id === cible)
  if (i >= 0) glisserVers(i)
}

/**
 * Le titre de la page suit l'onglet (RGAA 8.6). Nuxt l'annonce a chaque
 * changement (NuxtRouteAnnouncer, dans app.vue) : c'est ce qui dit a un
 * lecteur d'ecran qu'on est passe de « Swipe » a « Classement », puisque le
 * glissement entre onglets ne change pas de route.
 */
useHead({
  title: computed(() => {
    const nom = etat.value?.groupe?.nom
    const onglet = nomOnglet(index.value)
    return nom ? `${onglet} · ${nom}` : onglet
  })
})

/**
 * Les fleches ne doivent pas faire defiler le pager d'un onglet a l'autre :
 * au clavier, les onglets se choisissent dans la barre du bas, et sur l'onglet
 * de tri les fleches votent. Dans un champ, elles restent au champ.
 */
function flechesPager(e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  const cible = e.target as HTMLElement | null
  if (cible?.closest('input, textarea, select, [contenteditable="true"]')) return
  e.preventDefault()
}

/**
 * L'autre parent a paye pendant que j'avais l'app ouverte : elle doit se
 * debloquer seule, et le dire — sinon je vois encore le mur, et je paie une
 * seconde fois. Relu au retour sur l'app, et souvent quand on est bloque
 * (SectionTrier, FeuilleDebloquer).
 */
const payeParAutre = ref<string | null>(null)
async function verifierPaiement(): Promise<StatutPaiement | null> {
  const avant = !!etat.value?.groupe?.paye
  const s = await $fetch<StatutPaiement>(`/api/groupes/${gid}/paiement-statut`).catch(() => null)
  if (s?.paye && !avant) {
    await recharger().catch(() => null)
    payeParAutre.value = s.par
    // Pas de bandeau « c'est debloque » par-dessus mon propre retour de Stripe.
    // Et mon propre achat, appris par ici (payé sur un autre appareil, validé
    // après coup dans l'app iOS), ne s'annonce pas comme celui d'un autre.
    if (!confirmation.value) confirmation.value = s.par_moi ? 'ok' : 'partenaire'
  }
  return s
}
/**
 * Au retour sur l'app, la liste se relit — une demi-minute après le dernier
 * chargement au moins : ce que les autres y ont fait entre-temps, un prénom
 * ajouté surtout, dont la carte doit être là quand on revient (et quand on
 * touche la notification qui l'annonce). La tête de la pile ne bouge pas
 * (SectionTrier) : ce qui arrive se range derrière.
 */
function auRetourSurApp() {
  if (document.visibilityState !== 'visible' || !pret.value) return
  if (!etat.value?.groupe?.paye) verifierPaiement()
  if (Date.now() - chargeLe > 30000) recharger().catch(() => null)
}
onMounted(() => document.addEventListener('visibilitychange', auRetourSurApp))
onUnmounted(() => document.removeEventListener('visibilitychange', auRetourSurApp))

/**
 * L'achat de l'app iOS (useAchatApple) ne passe par aucun retour de page :
 * la feuille « Débloquer » dit ici comment il s'est fini, et un achat resté
 * en suspens puis repris au lancement s'annonce de lui-même.
 */
function annoncerPaiement(issue: 'ok' | 'avance' | 'lent-app', par?: string | null) {
  if (par !== undefined) payeParAutre.value = par
  confirmation.value = issue
}
function auDeblocage(e: Event) {
  if (Number((e as CustomEvent).detail?.groupe) !== Number(gid)) return
  recharger().then(() => { if (etat.value?.groupe?.paye) confirmation.value = 'ok' }).catch(() => null)
}
onMounted(() => window.addEventListener('babynamed:debloquee', auDeblocage))
onUnmounted(() => window.removeEventListener('babynamed:debloquee', auDeblocage))

const partage: EtatGroupe = {
  gid, etat, catalogue, parNom, origines, filtres, dejaVotes, aimes, vetos,
  mesVetos, poserVeto, retirerVeto, dejaPris, parDejaPris, ajouterDejaPris,
  retirerDejaPris, graphiesDe, ajouts, ajouterPrenom, retirerAjout, enTete,
  melange, rechargerMelange,
  proposer, retirerProposition, favoris, basculerFavori,
  communs, rechargerCommuns, votes, rechargerVotes, voter, feter,
  pret, recharger, ouvrirFiche, ouvrirFiltres, allerA, ouvrirDebloquer, verifierPaiement,
  annoncerPaiement
}
provide(CLE_GROUPE, partage)

// --- pastille des accords -------------------------------------------------
// « Il y a du nouveau en commun » doit se voir sans ouvrir l'onglet. On retient
// le nombre deja vu ; la pastille ne parle que de ce qui est arrive depuis.
const cleVus = `communs-vus:${gid}`
const vus = ref(0)
onMounted(() => {
  vus.value = Number(localStorage.getItem(cleVus) ?? 0)
  // C'est cette liste qu'on trie : l'accueil doit la mettre en avant, pas la
  // ranger parmi « mes autres listes ».
  marquerListeCourante(gid)
})
// Compté par graphie avant la réunion des sons : un vieux compte plus grand que
// la liste cacherait les prochains accords.
watch(communs, (l) => { if (l.length && vus.value > l.length) marquerVus() })
const nouveaux = computed(() => Math.max(0, communs.value.length - vus.value))
function marquerVus() {
  vus.value = communs.value.length
  try { localStorage.setItem(cleVus, String(vus.value)) } catch { /* mode prive */ }
}
watch([index, segment, communs], ([i, s]) => {
  if (ONGLETS[i as number]?.id === 'classement' && s === 'communs') marquerVus()
})

// --- navigation -----------------------------------------------------------
/**
 * Un onglet choisi l'est tout de suite, pas a la fin du glissement.
 *
 * L'index suivait le defilement : pendant les 300 ms de l'animation, le volet
 * vise restait inerte (voir le gabarit), l'onglet n'etait pas encore marque
 * courant et le titre annonce etait l'ancien. Un champ touche juste apres
 * l'onglet ne recevait rien. On pose donc l'index au clic, et on ignore les
 * positions intermediaires du glissement jusqu'a l'arrivee.
 */
let cibleGlisse: number | null = null
let finGlisse: any = null
function glisserVers(i: number) {
  vues.value = new Set([...vues.value, i])
  index.value = i
  cibleGlisse = i
  clearTimeout(finGlisse)
  // Filet : un doigt qui reprend la main pendant l'animation ne doit pas
  // laisser l'index fige sur une cible jamais atteinte.
  finGlisse = setTimeout(() => { cibleGlisse = null }, 900)
  history.replaceState(history.state, '', `/g/${gid}/${ONGLETS[i]!.id}`)
  const el = pager.value
  if (!el) return
  el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
}

let minuteur: any = null
function auDefilement() {
  const el = pager.value
  if (!el || !el.clientWidth) return
  const i = Math.round(el.scrollLeft / el.clientWidth)
  if (cibleGlisse !== null) {
    if (i !== cibleGlisse) return
    cibleGlisse = null
  }
  if (i === index.value) return
  index.value = i
  vues.value = new Set([...vues.value, i])
  clearTimeout(minuteur)
  minuteur = setTimeout(() => {
    history.replaceState(history.state, '', `/g/${gid}/${ONGLETS[i]!.id}`)
  }, 120)
}

onMounted(async () => {
  // position de depart sans animation, avant la premiere peinture visible
  await nextTick()
  const el = pager.value
  if (el) el.scrollLeft = index.value * el.clientWidth

  const c = await chargerCatalogue()
  base.value = c!.liste
  catalogue.value = c!.liste
  origines.value = c!.origines
  try { await recharger() } catch { return navigateTo('/') }
  await appliquerSelection()
  pret.value = true
  attendrePaiement()
})

/**
 * Le retour de Stripe.
 *
 * Stripe renvoie le navigateur sur `?paye=1` ET appelle le webhook, dans cet
 * ordre-la mais pas forcement dans ce delai : le webhook peut arriver une ou
 * deux secondes apres. Sans cette attente, quelqu'un qui vient de payer
 * retombe sur une liste bloquee et croit avoir paye pour rien.
 *
 * On n'ecrit RIEN ici — `?paye=1` ne prouve rien, il se tape dans la barre
 * d'adresse. On se contente de recharger jusqu'a ce que le serveur, lui, dise
 * que c'est paye.
 */
const confirmation = ref<'attente' | 'ok' | 'lent' | 'cadeau' | 'partenaire' | 'doublon' | 'avance' | 'lent-app' | null>(null)
const cadeauDe = computed(() => etat.value?.groupe?.cadeau_de as string | null)

async function attendrePaiement() {
  const route = useRoute()
  // Débloquée par un code cadeau (FeuilleCadeau, accueil) : c'est déjà fait,
  // côté serveur, avant d'arriver ici — on le dit, avec le nom de l'offrant.
  if (route.query.offerte === '1') {
    history.replaceState(history.state, '', `/g/${gid}/${ONGLETS[index.value]!.id}`)
    if (etat.value?.groupe?.paye) confirmation.value = 'cadeau'
    return
  }
  // Retour par « annuler » : la page Stripe se ferme et rend la place, sinon
  // l'autre parent ne pourrait pas payer pendant une demi-heure.
  if (route.query.paye === '0') {
    history.replaceState(history.state, '', `/g/${gid}/${ONGLETS[index.value]!.id}`)
    $fetch(`/api/groupes/${gid}/annuler-paiement`, { method: 'POST' }).catch(() => null)
    return
  }
  if (route.query.paye !== '1') return
  const session = typeof route.query.session_id === 'string' ? route.query.session_id : ''
  history.replaceState(history.state, '', `/g/${gid}/${ONGLETS[index.value]!.id}`)
  if (etat.value?.groupe?.paye) { confirmation.value = 'ok'; return }

  confirmation.value = 'attente'
  // D'abord demander au serveur de relire la session chez Stripe : si le
  // webhook est en retard — ou mal configure — c'est ce qui debloque.
  if (session) {
    try {
      const r = await $fetch<any>(`/api/groupes/${gid}/confirmer-paiement`,
        { method: 'POST', body: { session_id: session } })
      if (r?.paye && r?.raison === 'deja_payee_rembourse') {
        await recharger(); payeParAutre.value = r.par ?? null; confirmation.value = 'doublon'; return
      }
      if (r?.paye) { await recharger(); confirmation.value = 'ok'; return }
    } catch { /* le webhook prendra le relais */ }
  }
  for (const pause of [900, 1200, 1800, 2500, 4000]) {
    await new Promise(r => setTimeout(r, pause))
    try { await recharger() } catch { /* on reessaie */ }
    if (etat.value?.groupe?.paye) { confirmation.value = 'ok'; return }
  }
  confirmation.value = 'lent'
}
</script>

<template>
  <div class="cadre">
    <Ambiance />
    <!-- Les trois volets sont dans le DOM en meme temps (on glisse de l'un a
         l'autre) : ceux qu'on ne regarde pas sont inertes, sinon un lecteur
         d'ecran les lit a la suite et la tabulation s'y perd. -->
    <main id="contenu" ref="pager" class="pager" tabindex="-1"
          @scroll.passive="auDefilement" @keydown="flechesPager">
      <section :aria-label="nomOnglet(0)" :inert="index !== 0 || undefined">
        <SectionTrier v-if="vues.has(0)" :actif="index === 0" />
      </section>
      <!-- Hors de vue, ces deux-là ne suivent plus les votes (EnVeille) : le
           tri ne paie pas, à chaque geste, des écrans qu'on ne regarde pas. -->
      <section :aria-label="nomOnglet(1)" :inert="index !== 1 || undefined">
        <EnVeille v-if="vues.has(1)" :actif="index === 1">
          <SectionClassement :actif="index === 1"
                             :segment="segment" @segment="segment = $event" />
        </EnVeille>
      </section>
      <section :aria-label="nomOnglet(2)" :inert="index !== 2 || undefined">
        <EnVeille v-if="vues.has(2)" :actif="index === 2">
          <SectionReglages :actif="index === 2" />
        </EnVeille>
      </section>
    </main>

    <nav class="onglets" :aria-label="$t('VueGroupe.navigation')">
      <!-- la sortie, pas un onglet : elle quitte la liste -->
      <NuxtLink to="/" class="sortie">
        <span class="picto">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 11 12 4l8 7M6.5 9.6V19h11V9.6" />
          </svg>
        </span>
        {{ $t('VueGroupe.accueil') }}
      </NuxtLink>

      <!-- La pastille des nouveaux accords est un dessin : son sens passe dans
           le nom accessible, qui commence par le libelle visible (WCAG 2.5.3). -->
      <button v-for="(o, i) in ONGLETS" :key="o.id" type="button" :class="{ on: index === i }"
              :aria-current="index === i ? 'page' : undefined"
              :aria-label="o.id === 'classement' && nouveaux
                ? $t('VueGroupe.nouveaux', { onglet: nomOnglet(i), n: nouveaux })
                : undefined"
              @click="glisserVers(i)">
        <span class="picto">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <template v-if="o.id === 'swipe'">
              <rect x="4" y="3" width="16" height="18" rx="3" />
              <path d="M8 16h8" />
            </template>
            <template v-else-if="o.id === 'classement'">
              <path d="M5 19V9M12 19V5M19 19v-6" />
            </template>
            <template v-else>
              <!-- curseurs de reglage : une roue dentee a 21 px et 2,4 de
                   trait devient un soleil, ce qui ne veut plus rien dire -->
              <path d="M4 7h4M12 7h8M4 12h10M18 12h2M4 17h2M10 17h10" />
              <circle cx="10" cy="7" r="2" /><circle cx="16" cy="12" r="2" />
              <circle cx="8" cy="17" r="2" />
            </template>
          </svg>
          <i v-if="o.id === 'classement' && nouveaux" class="pastille" aria-hidden="true">{{ nouveaux }}</i>
        </span>
        {{ nomOnglet(i) }}
      </button>
    </nav>

    <FichePrenom v-if="fiche" :p="fiche" @fermer="fiche = null" />

    <EffetMatch v-if="fete" :prenom="fete.prenom" :avec="fete.avec" :revoir="fete.revoir"
                @fermer="finirFete" @communs="fete = null; allerA('communs')" />

    <FiltresPanneau v-if="filtresOuverts" v-model="filtres" :origines="origines"
                    :nb="nbFiltres" :nb-rares="nbRares" @fermer="fermerFiltres" />

    <FeuilleDebloquer v-if="debloquerOuvert" @fermer="debloquerOuvert = false" />

    <div v-if="confirmation" class="paiement" :class="confirmation"
         role="status" aria-live="polite" @click="confirmation = null">
      <template v-if="confirmation === 'attente'">
        {{ $t('VueGroupe.attente') }}
      </template>
      <template v-else-if="confirmation === 'ok'">
        {{ $t('VueGroupe.ok') }}
      </template>
      <template v-else-if="confirmation === 'partenaire'">
        {{ $t('VueGroupe.partenaire', { qui: payeParAutre ?? $t('VueGroupe.quelquun') }) }}
      </template>
      <template v-else-if="confirmation === 'doublon'">
        {{ $t('VueGroupe.doublon', { qui: payeParAutre ?? $t('VueGroupe.quelquun') }) }}
      </template>
      <template v-else-if="confirmation === 'avance'">
        {{ $t('VueGroupe.avance', { qui: payeParAutre ?? $t('VueGroupe.quelquun') }) }}
      </template>
      <template v-else-if="confirmation === 'lent-app'">
        {{ $t('VueGroupe.lentApp') }}
      </template>
      <template v-else-if="confirmation === 'cadeau'">
        {{ $t('VueGroupe.cadeau', { de: cadeauDe }) }}
      </template>
      <template v-else>
        {{ $t('VueGroupe.lent') }}
      </template>
    </div>
  </div>
</template>

<style scoped>
.pager:focus { outline: none; }
.cadre { height: 100%; }
.paiement { position: fixed; left: 12px; right: 12px; bottom: calc(76px + env(safe-area-inset-bottom)); z-index: 70;
  padding: 13px 16px; border-radius: 15px; background: var(--carte);
  border: 1px solid var(--trait); box-shadow: var(--ombre); font-size: .9rem;
  animation: monte-paiement .22s cubic-bezier(.2,.8,.3,1); }
.paiement.ok, .paiement.cadeau { background: color-mix(in srgb, var(--menthe) 45%, var(--carte));
  color: var(--encre); }
.paiement.lent, .paiement.lent-app { background: color-mix(in srgb, var(--peche) 45%, var(--carte));
  color: var(--encre); }
@media (min-width: 760px) { .paiement { max-width: 520px; margin-inline: auto; } }
@keyframes monte-paiement { from { transform: translateY(10px); opacity: 0 } }
.picto { position: relative; display: block; line-height: 0; }
.pastille { position: absolute; top: -5px; left: 50%; margin-left: 4px;
  min-width: 15px; height: 15px; padding: 0 4px; border-radius: 999px;
  background: var(--peche); color: var(--encre); font-size: .58rem;
  font-weight: 800; font-style: normal; line-height: 15px; text-align: center;
  font-variant-numeric: tabular-nums; }
</style>
