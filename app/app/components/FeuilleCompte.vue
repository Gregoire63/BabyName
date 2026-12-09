<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { signalerNom, signalerPasskeysRestantes } from '~/composables/usePasskey'
import { useEnregistrementDiffere, type OptionsEnvoi } from '~/composables/useEnregistrementDiffere'
import { t } from '~/composables/useLangue'

/**
 * Le compte, au meme endroit que le nom sur lequel on a tape.
 *
 * Le nom, les facons de se connecter, l'apparence et les notifications du
 * téléphone ne dépendent d'aucune liste : on touche son nom sur l'accueil, on
 * tombe sur ce qui le concerne. C'est le SEUL endroit où ils se règlent — les
 * réglages d'une liste les ont montrés un temps, et on les y prenait pour des
 * réglages de cette liste-là (SectionReglages).
 */
const emit = defineEmits<{ fermer: [] }>()
const { ouvrir: ouvrirLegal } = useFeuilleLegale()

const moi = useMoi()
const nom = ref(moi.value?.pseudo ?? '')
const enregistre = ref(false)
const erreur = ref('')

watch(moi, m => { if (m && !nom.value) nom.value = m.pseudo }, { immediate: true })

/**
 * Enregistré seul, pendant la frappe et en fermant la feuille : le blur seul
 * perdait le nom quand on la fermait par le bouton retour
 * (useEnregistrementDiffere). Deux lettres au moins, comme le veut le
 * serveur : on n'affiche pas d'erreur au milieu d'un mot.
 */
let envoye = ''
async function renommer(o: OptionsEnvoi = {}) {
  const p = nom.value.trim()
  if (p.length < 2 || p === moi.value?.pseudo || p === envoye) return
  envoye = p
  erreur.value = ''
  try {
    await $fetch('/api/auth/pseudo', { method: 'POST', body: { pseudo: p }, keepalive: o.keepalive })
  } catch {
    envoye = ''
    if (!o.keepalive) erreur.value = t('FeuilleCompte.nomRate')
    return
  }
  if (o.keepalive) { rafraichirMoi().then(() => signalerNom()).catch(() => {}); return }
  await rafraichirMoi()
  signalerNom()
  enregistre.value = true
  setTimeout(() => enregistre.value = false, 1600)
}
const nomAuto = useEnregistrementDiffere(renommer)

async function sortir() {
  // Dans l'app des stores : ce téléphone ne doit plus être prévenu pour ce
  // compte (avant de perdre la session, qui autorise à le retirer).
  await oublierPush()
  await $fetch('/api/auth/sortir', { method: 'POST' }).catch(() => null)
  viderStockageLocal()
  moi.value = null; marquerConnexion(false)
  // Qui vient de se déconnecter veut revenir : l'onglet Connexion, pas Inscription.
  await navigateTo('/connexion?mode=connexion')
}

// --- mes donnees (RGPD) ---------------------------------------------------
/**
 * Acces, portabilite, effacement : depuis l'app, sans ecrire a personne.
 *
 * La suppression demande de taper le mot en entier. Un bouton « Etes-vous
 * sur ? » se valide par reflexe ; un mot a ecrire, non — et c'est
 * irreversible, pour soi comme pour les listes ou l'on est seul.
 */
/**
 * « Télécharger mes données », dans l'app des stores. Une page n'y télécharge
 * rien : suivi tel quel, le lien remplaçait l'app par le fichier affiché en
 * clair, sans retour possible. On lit donc le fichier ici et on le confie au
 * natif, qui ouvre la feuille du téléphone — enregistrer dans Fichiers,
 * l'envoyer. Dans un navigateur, le lien fait son travail.
 */
const coquille = useCoquille()
const exportEnCours = ref(false)
const exportRate = ref(false)
async function exporter(e: Event) {
  if (!coquille.dansApp) return
  e.preventDefault()
  if (exportEnCours.value) return
  exportEnCours.value = true
  exportRate.value = false
  try {
    const r = await fetch('/api/moi/donnees')
    if (!r.ok) throw new Error(String(r.status))
    const nom = /filename="?([^";]+)/.exec(r.headers.get('content-disposition') ?? '')?.[1]
      ?? 'babynamed-mes-donnees.json'
    // Deux minutes : la feuille du téléphone attend qu'on choisisse.
    const fait = await coquille.demander('fichier',
      { nom, mime: 'application/json', texte: await r.text() }, 120000)
    exportRate.value = !fait?.ok
  } catch { exportRate.value = true } finally { exportEnCours.value = false }
}

// --- les notifications du téléphone ----------------------------------------
/**
 * Dans l'app des stores seulement (usePush) : ailleurs, ou sur un téléphone
 * qui ne peut pas, la section n'existe pas.
 *
 * Un bouton, pas un interrupteur trompeur : iOS ne pose sa question qu'UNE
 * fois, et un refus ne se rattrape que dans les réglages du téléphone. La
 * section dit donc où on en est, et propose le geste qui reste possible.
 *
 * Ce qui arrive : ce qui se passe dans ses listes quand on n'y est pas
 * (server/utils/push.ts). Jamais le prénom — il s'afficherait sur un écran
 * verrouillé.
 */
const push = usePush()
const pushOccupe = ref(false)
async function reglerPush(f: () => Promise<void>) {
  if (pushOccupe.value) return
  pushOccupe.value = true
  try { await f() } finally { pushOccupe.value = false }
}

const demandeSuppression = ref(false)
const confirmation = ref('')
const suppressionEnCours = ref(false)
const erreurSuppression = ref('')
// Le mot à taper suit la langue ; « SUPPRIMER » reste accepté partout, et
// c'est lui qui part au serveur.
const motConfirmation = computed(() => t('FeuilleCompte.motConfirmation'))
const confirme = computed(() => {
  const m = confirmation.value.trim().toUpperCase()
  return m === 'SUPPRIMER' || m === motConfirmation.value
})

function annulerSuppression() {
  demandeSuppression.value = false
  confirmation.value = ''
  erreurSuppression.value = ''
}

// --- outils de developpement ----------------------------------------------
/**
 * La base locale se gere d'ici (outils-dev/OutilsCompte.vue). Le composant
 * n'est importe qu'en developpement : au build, `import.meta.dev` vaut false,
 * l'import disparait, et rien de ces outils n'entre dans le bundle.
 */
const OutilsDev = import.meta.dev
  ? defineAsyncComponent(() => import('~/outils-dev/OutilsCompte.vue')) : null

async function supprimerCompte() {
  if (!confirme.value || suppressionEnCours.value) return
  suppressionEnCours.value = true
  erreurSuppression.value = ''
  try {
    // De quoi dire ensuite au trousseau que ces passkeys ne servent plus.
    const pk = await $fetch<any>('/api/auth/passkeys').catch(() => null)
    await $fetch('/api/moi/supprimer', { method: 'POST', body: { confirmation: 'SUPPRIMER' } })
    if (pk?.userID) signalerPasskeysRestantes({ rpID: pk.rpID, userID: pk.userID, restantes: [] })
    viderStockageLocal()
    moi.value = null; marquerConnexion(false)
    await navigateTo('/connexion?compte=supprime')
  } catch {
    erreurSuppression.value = t('FeuilleCompte.suppressionRatee')
  } finally {
    suppressionEnCours.value = false
  }
}
</script>

<template>
  <Feuille :titre="$t('FeuilleCompte.titre')" @fermer="emit('fermer')">
    <section class="pile">
      <div class="ligne">
        <label for="compte-nom" class="etiquette" style="flex:1">{{ $t('FeuilleCompte.nomAffiche') }}</label>
        <span class="mini doux" role="status">{{ enregistre ? $t('FeuilleCompte.enregistre') : '' }}</span>
      </div>
      <!-- enregistré en quittant le champ (ou par Entrée) : pas de bouton -->
      <input id="compte-nom" v-model="nom" class="champ" maxlength="40"
             autocomplete="nickname" @input="nomAuto.planifier" @blur="nomAuto.maintenant()"
             @keyup.enter="($event.target as HTMLInputElement).blur()">
      <p v-if="erreur" class="mini" role="alert" style="color:var(--non);margin:0">{{ erreur }}</p>
    </section>

    <section class="pile" aria-labelledby="compte-connexion">
      <h3 id="compte-connexion" class="etiquette">{{ $t('FeuilleCompte.seConnecter') }}</h3>
      <MoyensConnexion />
    </section>

    <section class="pile" aria-labelledby="compte-theme">
      <h3 id="compte-theme" class="etiquette">{{ $t('FeuilleCompte.apparence') }}</h3>
      <ChoixTheme />
      <p class="mini doux" style="margin:0">{{ $t('FeuilleCompte.surCetAppareil') }}</p>
    </section>

    <section class="pile" aria-labelledby="compte-langue">
      <h3 id="compte-langue" class="etiquette">{{ $t('ChoixLangue.titre') }}</h3>
      <ChoixLangue />
    </section>

    <section v-if="push.etat.value !== 'absent'" class="pile" aria-labelledby="compte-push">
      <div class="ligne">
        <h3 id="compte-push" class="etiquette" style="flex:1">{{ $t('FeuilleCompte.notifications') }}</h3>
        <span class="mini doux" role="status">{{ push.etat.value === 'actif' ? $t('FeuilleCompte.activees') : '' }}</span>
      </div>
      <button v-if="push.etat.value === 'actif'" type="button" class="btn btn-0 mini" style="align-self:flex-start"
              :disabled="pushOccupe" @click="reglerPush(push.couper)">
        {{ $t('FeuilleCompte.couper') }}
      </button>
      <button v-else type="button" class="btn" :disabled="pushOccupe" @click="reglerPush(push.activer)">
        {{ push.etat.value === 'refuse' ? $t('FeuilleCompte.autoriser') : $t('FeuilleCompte.activer') }}
      </button>
    </section>

    <section class="pile" aria-labelledby="compte-donnees">
      <h3 id="compte-donnees" class="etiquette">{{ $t('FeuilleCompte.mesDonnees') }}</h3>
      <p class="mini doux" style="margin:0">
        <a href="/confidentialite" class="lien" aria-haspopup="dialog" @click.prevent="ouvrirLegal('/confidentialite')">{{ $t('FeuilleCompte.ceQuOnGarde') }}</a>.
      </p>
      <a class="btn mini telecharger" href="/api/moi/donnees" download :aria-busy="exportEnCours || undefined"
         @click="exporter">{{ $t('FeuilleCompte.telecharger') }}</a>
      <p v-if="exportRate" class="mini" role="alert" style="color:var(--non);margin:0">
        {{ $t('FeuilleCompte.exportRate') }}
      </p>
    </section>

    <!-- Une ligne dans la feuille, pas un pied fixe : la déconnexion et les
         liens légaux y prenaient 143 px d'écran en permanence, pour un geste
         qu'on fait rarement. -->
    <section class="pile">
      <button type="button" class="btn btn-0 mini sortir" @click="sortir">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14 4.5h3a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5h-3" /><path d="m9.5 8-4 4 4 4" /><path d="M5.5 12H15" />
        </svg>
        {{ $t('FeuilleCompte.deconnecter') }}
      </button>
    </section>

    <!-- Ce qui ne se défait pas, à part et en dernier (comme dans les
         réglages d'une liste). -->
    <section class="pile zone-danger" aria-labelledby="compte-danger">
      <h3 id="compte-danger" class="etiquette">{{ $t('FeuilleCompte.zoneDanger') }}</h3>
      <button v-if="!demandeSuppression" type="button" class="btn mini contour-danger"
              @click="demandeSuppression = true">
        {{ $t('FeuilleCompte.supprimer') }}
      </button>

      <div v-else class="pile suppression" role="group" aria-labelledby="titre-suppression">
        <p id="titre-suppression" class="mini" style="margin:0">
          <strong>{{ $t('FeuilleCompte.suppressionTitre') }}</strong> {{ $t('FeuilleCompte.suppressionTexte') }}
        </p>
        <label for="compte-confirmation" class="mini">
          {{ $t('FeuilleCompte.pourConfirmer') }} <strong>{{ motConfirmation }}</strong>
        </label>
        <!-- Pas de v-model : le bouton se dégrise dès le mot écrit (utils/frappe.ts). -->
        <input id="compte-confirmation" :value="confirmation" class="champ" autocomplete="off"
               autocapitalize="characters" spellcheck="false"
               @input="confirmation = frappe($event)" @keyup.enter="supprimerCompte">
        <p v-if="erreurSuppression" class="mini" role="alert" style="color:var(--non);margin:0">
          {{ erreurSuppression }}
        </p>
        <div class="ligne">
          <button type="button" class="btn mini btn-danger" :disabled="!confirme || suppressionEnCours"
                  @click="supprimerCompte">
            {{ suppressionEnCours ? $t('FeuilleCompte.suppressionEnCours') : $t('FeuilleCompte.supprimerDefinitivement') }}
          </button>
          <button type="button" class="btn btn-0 mini doux" @click="annulerSuppression">{{ $t('FeuilleCompte.annuler') }}</button>
        </div>
      </div>
    </section>

    <component :is="OutilsDev" v-if="OutilsDev" />

    <PiedLegal class="legal" />
  </Feuille>
</template>

<style scoped>
.pile + .pile { margin-top: 18px; padding-top: 18px; border-top: 1px solid var(--trait); }
.etiquette { margin: 0; font-size: .68rem; text-transform: uppercase; letter-spacing: .07em;
  font-weight: 800; color: var(--doux); }
.etiquette:is(h3) { line-height: 1.5; }
.telecharger { align-self: flex-start; text-decoration: none; }
.sortir { align-self: flex-start; padding-left: 0; display: inline-flex; align-items: center; gap: 8px; }
.sortir svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2;
  stroke-linecap: round; stroke-linejoin: round; }
/* La zone de danger : son titre et ses boutons en rouge, les mêmes que dans
   les réglages d'une liste (SectionReglages). */
.zone-danger .etiquette { color: var(--non); }
.contour-danger { align-self: flex-start; background: transparent; color: var(--non);
  border-color: color-mix(in srgb, var(--non) 50%, var(--trait)); }
.legal { margin-top: 22px; }
.suppression { padding: 12px 14px; border-radius: var(--r-s);
  border: 1px solid color-mix(in srgb, var(--non) 45%, var(--trait)); gap: 10px; }
.btn-danger { background: var(--non); border-color: var(--non); color: var(--fond); }

</style>
