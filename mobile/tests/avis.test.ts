/** La note sur le store : on la demande si le téléphone sait, et un échec ne remonte jamais. */
const mockAvis = { disponible: true, casse: false, demandes: 0 }
jest.mock('expo-store-review', () => ({
  isAvailableAsync: async () => mockAvis.disponible,
  requestReview: async () => { mockAvis.demandes++; if (mockAvis.casse) throw new Error('pas de fenêtre') }
}))
jest.mock('../src/site', () => ({ EXPO_GO: false }))
import { demanderAvis } from '../src/avis'

test('disponible : une demande', async () => {
  await demanderAvis()
  expect(mockAvis.demandes).toBe(1)
})
test('pas disponible : rien', async () => {
  mockAvis.disponible = false
  await demanderAvis()
  expect(mockAvis.demandes).toBe(1)
})
test('un échec du téléphone ne remonte pas', async () => {
  mockAvis.disponible = true; mockAvis.casse = true
  await expect(demanderAvis()).resolves.toBeUndefined()
})
