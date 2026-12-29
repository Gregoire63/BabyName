<script setup lang="ts">
/**
 * « On vous prévient demain ? » : au premier mur de la version gratuite, dans
 * l'app des stores (SectionTrier). Une seule fois par téléphone, à la place
 * de l'offre qui s'ouvrait là : le bouton discret du mur, caché sous cette
 * offre, n'avait jamais été touché (0 fois sur 61 jours-téléphones, fin
 * décembre 2026). L'offre, elle, garde son bouton sur le mur, et s'ouvre au
 * retour sur l'onglet.
 *
 * La question du téléphone ne vient qu'APRÈS le geste : iOS ne la pose
 * qu'une fois (usePush).
 */
const props = defineProps<{ jour: number | string }>()
const emit = defineEmits<{ fermer: [] }>()
const push = usePush()
const envoi = ref(false)
async function prevenir(fermer: () => void) {
  if (envoi.value) return
  envoi.value = true
  try { await push.activer() } finally { envoi.value = false; fermer() }
}
onMounted(() => push.proposee())
</script>

<template>
  <Feuille :titre="$t('FeuilleRappel.titre')" @fermer="emit('fermer')">
    <template #default="{ fermer }">
      <div class="pile rappel">
        <p style="margin:0">{{ $t('FeuilleRappel.texte', { n: props.jour }) }}</p>
        <p class="mini doux" style="margin:0">{{ $t('FeuilleRappel.detail') }}</p>
        <button type="button" class="btn btn-1" :aria-busy="envoi" @click="prevenir(fermer)">
          {{ $t('FeuilleRappel.oui') }}
        </button>
        <button type="button" class="btn btn-0" @click="fermer()">{{ $t('FeuilleRappel.non') }}</button>
      </div>
    </template>
  </Feuille>
</template>

<style scoped>
.rappel { gap: 12px; }
</style>
