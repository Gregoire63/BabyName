<script setup lang="ts">
/**
 * « Choisir à deux » : proposée UNE fois par liste, au 50e prénom jugé
 * quand on y est seul (SectionTrier), et depuis le mur de la version
 * gratuite. L'app ne sert vraiment qu'à deux — chacun trie de son côté,
 * elle montre les prénoms aimés par les deux — et une liste solo s'arrête
 * au premier « revenez demain ».
 *
 * Le contenu est celui de « Inviter quelqu'un » (InvitationListe), pour que
 * le lien, le code et l'avertissement restent les mêmes partout.
 */
import { useGroupeCourant } from '~/composables/etatGroupe'

const emit = defineEmits<{ fermer: [] }>()
const g = useGroupeCourant()
const groupe = computed(() => (g.etat.value?.groupe ?? {}) as any)
const nbDecideurs = computed(() =>
  (g.etat.value?.avancement ?? []).filter((m: any) => m.role !== 'observateur').length || 1)
</script>

<template>
  <Feuille :titre="$t('FeuilleInviter.titre')" @fermer="emit('fermer')">
    <template #default="{ fermer }">
    <div class="pile inviter">
      <p class="intro">{{ $t('FeuilleInviter.intro') }}</p>
      <ol class="etapes mini doux">
        <li>{{ $t('FeuilleInviter.etape1') }}</li>
        <li>{{ $t('FeuilleInviter.etape2') }}</li>
      </ol>
      <InvitationListe v-if="groupe.code_invitation" :gid="g.gid" :code="groupe.code_invitation"
                       :code-obs="groupe.code_observateur ?? null" :paye="!!groupe.paye"
                       :nb-decideurs="nbDecideurs" :nb-communs="g.communs.value?.length ?? 0"
                       @debloquer="fermer(); g.ouvrirDebloquer()" @code-obs="g.recharger()" />
      <button type="button" class="btn btn-0" @click="fermer()">{{ $t('FeuilleInviter.plusTard') }}</button>
    </div>
    </template>
  </Feuille>
</template>

<style scoped>
.inviter { gap: 12px; }
.intro { margin: 0; }
.etapes { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; }
</style>
