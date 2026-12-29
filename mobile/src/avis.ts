import { EXPO_GO } from './site'

/**
 * Demander une note sur le store.
 *
 * La fenêtre est celle du téléphone (StoreKit sur iPhone, Google Play sur
 * Android) : il la montre ou non, à son rythme (trois fois par an au plus sur
 * iPhone), et ne dit pas ce qu'on y a répondu. La page choisit le moment
 * (un troisième accord, app/app/composables/useAvis.ts) ; ici, rien d'autre.
 *
 * Le module se charge au moment de s'en servir : absent (Expo Go, une app qui
 * ne l'embarque pas), il ne coûte pas le démarrage.
 */
export async function demanderAvis(): Promise<void> {
  if (EXPO_GO) return
  try {
    const StoreReview: typeof import('expo-store-review') = require('expo-store-review')
    if (await StoreReview.isAvailableAsync()) await StoreReview.requestReview()
  } catch { /* pas de fenêtre : la page n'attend rien */ }
}
