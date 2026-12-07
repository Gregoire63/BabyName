-- ============================================================================
--  Les COMPTEURS du tunnel de vente, sans pistage
--
--  Combien voient l'offre (la feuille « Débloquer la liste » s'ouvre) et
--  combien touchent son bouton. Avant, rien ne le disait : du mur de la
--  version gratuite au paiement, le tunnel avait un trou au milieu.
--
--  Un total par jour (de Paris), par plateforme (web, ios, android) et par
--  événement : ni compte, ni liste, ni appareil, ni heure. Le site promet
--  « sans pistage » : on compte des gestes, on ne suit personne.
--  Lu par marketing/analyse/tunnel-quota.sql (hors git).
-- ============================================================================
create table if not exists compteurs (
  jour text not null,
  plateforme text not null,
  evenement text not null,
  n integer not null default 0,
  primary key (jour, plateforme, evenement)
);
