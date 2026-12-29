#!/usr/bin/env python3
"""
Clé de prononciation pour les prénoms français.

À quoi ça sert : dans la pile de swipe, juger Nelya, Nélya, Nélia, Nelia et
Nëlya l'un après l'autre, c'est cinq cartes pour une seule décision.

BIAIS ASSUMÉ : sous-regrouper plutôt que sur-regrouper. Fusionner deux prénoms
qui sonnent différemment supprime un choix réel — c'est une faute. Les laisser
séparés ne fait que conserver l'état actuel.

Ce biais a une conséquence nette sur la méthode. On ne fait PAS de
transcription phonétique complète : on neutralise seulement les décorations
qui ne s'entendent pas — accents, h, lettres doublées, y/i, k/c/qu, ph/f,
tréma, e muet final. On ne réinterprète jamais un digramme vocalique.

Une première version le faisait (ai → è, en → nasale) et ses plus gros groupes
étaient faux : elle mettait Ella avec Ayla, Eden avec Ayden, Eden avec Edem.
Ce sont des prénoms différents. La règle française « ai se dit è » est vraie
pour les mots français et fausse pour Ayla, Ayden, Kayla, Layna, qui sont
justement ceux qui peuplent la longue traîne. En doutant, on laisse deux
cartes ; c'est le prix, et il est bien plus bas que l'inverse.
"""
from __future__ import annotations
import re
import unicodedata

VOYELLES = set("aeiou")


def _mot(m: str) -> str:
    if not m:
        return ""
    s = unicodedata.normalize("NFD", m.lower().strip())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")   # accents et tréma
    s = s.replace("æ", "ae").replace("œ", "oe").replace("ç", "s")

    # --- digrammes consonantiques, avant que le h ne disparaisse ---------
    s = s.replace("sch", "C").replace("sh", "C")
    s = re.sub(r"ch([lr])", r"k\1", s)           # Chloe, Christian
    s = s.replace("ch", "C")                      # C = son « ch »
    s = s.replace("ph", "f")
    s = s.replace("th", "t")
    s = s.replace("gn", "N")                      # N = son « gn »
    s = s.replace("h", "")                        # Noah = Noa, Lehna = Lena

    # --- s sonore entre voyelles, AVANT que le c ne devienne s -----------
    # Sinon Alice devenait « aliz » : le s issu d'un c n'est jamais sonore.
    s = re.sub(r"(?<=[aeiouy])s(?=[aeiouy])", "z", s)

    s = s.replace("y", "i")                       # Elya = Elia, Gabryel = Gabriel

    # --- consonnes --------------------------------------------------------
    s = s.replace("qu", "k").replace("q", "k").replace("ck", "k")
    s = re.sub(r"c(?=[ei])", "s", s)
    s = s.replace("c", "k")
    s = re.sub(r"g(?=[ei])", "J", s)              # J = son « j »
    s = s.replace("gu", "g")
    s = s.replace("j", "J")
    s = s.replace("x", "ks")
    s = s.replace("w", "v")                       # Wanda / Vanda

    # --- lettres doublees : aucune ne s'entend ---------------------------
    s = re.sub(r"(.)\1+", r"\1", s)

    # --- e muet final, apres consonne seulement --------------------------
    # Sauf apres n ou m : la, le e final ne se tait pas, il DENASALISE.
    # Manon /manɔ̃/ n'est pas Manone /manɔn/, Sohan n'est pas Sohane, Jean
    # n'est pas Jeanne. Les confondre, c'est supprimer un prenom.
    if len(s) > 2 and s.endswith("e") and s[-2] not in VOYELLES and s[-2] not in "nm":
        s = s[:-1]
    return s


def prononciation(nom: str) -> str:
    """Clé de prononciation. Deux prénoms qui la partagent s'écrivent
    différemment mais se disent pareil."""
    parties = [p for p in re.split(r"[-\s’']+", str(nom)) if p]
    return "-".join(_mot(p) for p in parties)


# ---------------------------------------------------------------------------
# LE SON : un cran plus large que la clé, pour la pile seulement.
#
# La clé ci-dessus reste celle des fiches publiques et de la recherche. Elle
# laissait revenir dans le tri des prénoms que tout le monde dit pareil :
# Charlie puis Charly, Rayan puis Rayane, Ayden puis Eyden. `son` les réunit.
# Il ne sert qu'à RÉUNIR deux prénoms de même sexe (regrouper, plus bas) : le
# e final de Rayane ne change rien à Rayan, celui de Valentine change tout à
# Valentin, mais ces deux-là ne sont pas du même sexe.
# ---------------------------------------------------------------------------

# Ce qu'aucune règle ne dit sans se tromper ailleurs. À gauche la graphie
# (sans accent), à droite celle dont elle partage le son.
MEMES = {
    "margot": "margo", "mahaut": "maho", "michael": "mikael", "michaela": "mikaela",
    "yasin": "yassin", "yasine": "yassine", "hasan": "hassan", "wasim": "wassim",
    "qasim": "kassim", "kasim": "kassim", "asil": "assil", "melisa": "melissa",
    "lisandro": "lissandro", "yousef": "youssef", "yousouf": "youssouf",
    "yusuf": "yussuf", "ezra": "esra", "elza": "elsa", "luiz": "luis",
    "eliaz": "elias", "thibault": "thibaut", "thibaud": "thibaut",
    "arnault": "arnaud", "renault": "renaud",
}
# « au » y fait deux sons.
AU_SEPARE = {"saul", "saule", "raul", "esau", "emmaus"}
# Même sexe, et pourtant le e final s'entend.
# (en clés : toutes leurs graphies suivent, Aarone comme Harone).
E_SONORE = {_mot(x) for x in ("manone", "sohane", "simone", "romane", "leone", "harone", "ioane", "iyane",
                                  "divine", "kane", "shane", "zane", "dane", "lane", "jane")}


def _son_mot(m: str) -> str:
    brut = unicodedata.normalize("NFC", m.lower().strip())
    nu = "".join(c for c in unicodedata.normalize("NFD", brut) if unicodedata.category(c) != "Mn")
    if nu in MEMES:
        brut = nu = MEMES[nu]
    # Charlie, Charlye = Charly ; pas « Zoé », ni « Amélié »
    if _mot(nu) not in E_SONORE and re.search(r"[^aeiouy]([iy])e$", brut):
        nu = nu[:-1]
    # Paul = Pol, Marceau = Marso ; pas Saül, ni Daoud
    if nu not in AU_SEPARE and "ü" not in brut:
        nu = re.sub(r"ceau", "sso", nu)                # Marceau, pas Marco
        nu = re.sub(r"(?<![aeiouy])e?au", "o", nu)
    # Rayane = Rayan, Tasnime = Tasnim ; pas Jeanné
    if _mot(nu) not in E_SONORE and re.search(r"[aeiouyéèêëïîöô](n+|m+)e$", brut):
        nu = nu[:-1]
    # Eyden = Ayden, Keylan = Kaylan, Meyron = Mayron. Pas Eya/Aya, ni
    # Leïla/Layla, ni Neil/Nahil ; et le c de Ceylin reste un s.
    nu = re.sub(r"(?<![cg])e([iy])(?=[dnsm]|ro|l+(?:a[^ah]|[iy]|o))", r"a\1", nu)
    return _mot(nu)


def son(nom: str) -> str:
    """Le son d'un prénom, pour réunir les cartes de la pile."""
    return "-".join(_son_mot(p) for p in re.split(r"[-\s’']+", str(nom)) if p)


def regrouper(prenoms: list[dict]) -> list[int]:
    """Le groupe de chaque prénom dans la pile : l'indice du premier de son groupe.

    `prenoms` : {label, sexe ('f', 'm', 'fm'), n}, du plus donné au
    moins donné. Deux prénoms du même sexe qui partagent la clé
    OU le son n'en font qu'un. Un prénom mixte rejoint le groupe de son son :
    Sasha (mixte) et Sacha (garçon) faisaient deux cartes. S'il y a un groupe
    de filles ET un de garçons (Maël, Maëlle), il va vers le plus donné des
    deux (Charlie vers Charly), et ne les réunit jamais.
    """
    parent = list(range(len(prenoms)))

    def tete(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def unir(i: int, j: int) -> None:
        a, b = tete(i), tete(j)
        if a != b:
            parent[max(a, b)] = min(a, b)

    # La clé oublie les accents : Harrie y vaut Arié. Une clé où quelqu'un finit
    # par « é » (hors des très rares) n'a donc pas de son plus large : il
    # relierait Arié à Harry.
    fins = {prononciation(p["label"]) for p in prenoms if p["n"] >= 20 and re.search("é(e|h)?$", unicodedata.normalize("NFC", p["label"]))}
    cles = []
    for p in prenoms:
        c = prononciation(p["label"])
        cles.append((("c", c),) if c in fins else (("c", c), ("s", son(p["label"]))))
    premier: dict = {}
    for i, p in enumerate(prenoms):
        for c in cles[i]:
            unir(premier.setdefault((c, p["sexe"]), i), i)
    # Les mixtes, groupe par groupe.
    poids: dict[int, float] = {}
    mixtes: dict[int, list[int]] = {}
    for i, p in enumerate(prenoms):
        poids[tete(i)] = poids.get(tete(i), 0) + p["n"]
        if p["sexe"] == "fm":
            mixtes.setdefault(tete(i), []).append(i)
    # Toutes les têtes d'abord, les réunions ensuite : un mixte ne sert pas de
    # pont entre deux groupes d'un même sexe.
    voisins = {t: {tete(premier[(c, s)]) for i in membres for c in cles[i] for s in "mf" if (c, s) in premier}
               for t, membres in mixtes.items()}
    for t, v in voisins.items():
        if v:
            unir(t, min(v, key=lambda j: (-poids[j], j)))
    return [tete(i) for i in range(len(prenoms))]
