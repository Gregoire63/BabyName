import type { Textes } from '../composables/useLangue'

export default {
  fr: {
    avant: 'Voir babyNamed plus souvent dans Google :',
    // Imposé par Google, mot pour mot (plus « sources préférées »).
    ajouter: 'Ajouter aux favoris',
    nouvelOnglet: ' (Google, nouvel onglet)'
  },
  en: {
    avant: 'See babyNamed more often on Google:',
    // Google's own wording, word for word.
    ajouter: 'Add to favorites',
    nouvelOnglet: ' (Google, new tab)'
  }
} satisfies Textes
