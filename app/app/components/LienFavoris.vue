<script setup lang="ts">
/**
 * « Ajouter aux favoris » de Google (shared/utils/favoris.ts) : le lien
 * profond vers l'outil de Google, ouvert dans un nouvel onglet, dessiné aux
 * couleurs du site. Aucun script ni image de Google : rien ne part chez
 * Google tant qu'on n'a pas touché le lien.
 *
 * Sur le site seulement : l'app des stores n'ouvre pas Google (même règle que
 * les liens vers les pages publiques). Dans une autre langue que le français
 * et l'anglais, le libellé reste celui de Google en anglais (useLangue) ;
 * l'outil, lui, s'ouvre dans la langue du navigateur.
 *
 * Places : la connexion (l'accueil de qui n'a pas de compte) et l'accueil
 * connecté. Jamais les fiches prénoms : leur gabarit est gelé (SEO, 06/12).
 */
const coquille = useCoquille()
</script>

<template>
  <p v-if="!coquille.dansApp" class="favoris">
    <span class="avant">{{ $t('LienFavoris.avant') }}</span>
    <a :href="FAVORIS_GOOGLE" target="_blank" rel="noopener" class="lien-favoris">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3.6l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.62l-5.1 2.68.98-5.68L3.75 9.6l5.7-.83z" />
      </svg>
      {{ $t('LienFavoris.ajouter') }}<span class="sr-only">{{ $t('LienFavoris.nouvelOnglet') }}</span>
    </a>
  </p>
</template>

<style scoped>
.favoris { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 10px;
  margin: 0; font-size: .85rem; color: var(--doux); text-align: center; }
.lien-favoris { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 6px 14px;
  border: 1px solid var(--trait); border-radius: var(--pastille); background: var(--carte);
  color: var(--texte); font-weight: 700; text-decoration: none; transition: transform .15s, border-color .15s; }
.lien-favoris:hover { border-color: var(--peche); transform: translateY(-1px); }
.lien-favoris:active { transform: scale(.98); }
svg { width: 16px; height: 16px; flex: none; fill: var(--peche); stroke: var(--texte); stroke-width: 1.6;
  stroke-linejoin: round; }
@media (prefers-reduced-motion: reduce) { .lien-favoris { transition: none; } }
</style>
