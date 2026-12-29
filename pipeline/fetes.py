"""Le jour de fête de chaque prénom, d'après les pages des jours de Wikipédia FR.

Chaque page de jour (« 15 mars ») a une section « Prénoms du jour » : « Bonne
fête aux Louise et ses variantes : Lilou, Loïs… Et aussi aux : … ». C'est le
calendrier de l'usage français (celui des agendas), pas celui des saints les
plus connus dans le monde : la Saint-Nicolas est le 6 décembre, pas le 13
novembre (Nicolas Ier, pape), ce que donnait l'extraction Wikidata.

Source A, les pages des jours. Une section se lit par ordre de poids :
  0. le prénom à qui la page souhaite sa fête (« Bonne fête aux Louise ») ;
  1. ses variantes (« et ses variantes : Lilou, Loïs ») ;
  2. les prénoms du « Et aussi aux : » ;
  3. les variantes de ceux-là.
Ce qui renvoie à un autre jour (« voir le 10 novembre pour Léo », « fêtées
plutôt le 30 janvier ») est écarté : ces prénoms-là ont leur propre page.

Source B, la section « Fête » de la page du prénom (« Alice (prénom) » :
« Alice est fêtée le 16 décembre »). Elle cite souvent plusieurs saints ;
la première date est celle que la page donne pour le prénom.

Ce qu'on garde, d'un jour faux on préfère pas de jour du tout :
  - A0/A1 seul jour : gardé si B n'existe pas ou cite aussi ce jour ;
  - A0/A1 sur plusieurs jours : le premier jour de B s'il est parmi eux ;
  - sinon, le premier jour de B ;
  - sinon A2 seul jour (« Et bonne fête aussi aux Gabriel ») ;
  - A3 seul ne suffit pas.
26 pages de jours n'ont pas de section des prénoms (25 août, 6 décembre…) :
CORRECTIONS ci-dessous, chacune vérifiée contre la page du jour (le saint
doit y être cité, sinon le script s'arrête).

Entrées : data/raw/wikipedia_prenoms_du_jour.json, wikipedia_fete_des_prenoms.json
          (pipeline/fetes_telecharger.py)
Sortie  : data/raw/fetes.json  {prénom: [jour, mois, source]}, source « A », « B » ou « AB »
"""
from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENTREE = ROOT / "data" / "raw" / "wikipedia_prenoms_du_jour.json"
ENTREE_B = ROOT / "data" / "raw" / "wikipedia_fete_des_prenoms.json"
PAGES = ROOT / "data" / "build" / "wikipedia_jours.json"
SORTIE = ROOT / "data" / "raw" / "fetes.json"
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
        "septembre", "octobre", "novembre", "décembre"]

# Fêtes des jours sans section « Prénoms du jour ». Pour chacune : le saint
# tel que la page du jour le cite. Le script vérifie qu'il y est.
# Et quelques grands prénoms que les pages fêtent deux fois à égalité (Joseph
# le 19 mars et le 1er mai, Valentin le 14 février et le 9 août) : le jour de
# leur saint le plus fêté en France.
CORRECTIONS: dict[str, tuple[str, str]] = {
    "Louis": ("25 août", "Louis IX"),
    "Nicolas": ("6 décembre", "Nicolas de Myre"),
    "Joseph": ("19 mars", "Joseph (Nouveau Testament)"),
    "Valentin": ("14 février", "Valentin"),
    "Jeanne": ("30 mai", "Jeanne d'Arc"),
    "Benoît": ("11 juillet", "Benoît de Nursie"),
}

DATE = r"(?:1er|[12]?\d|3[01]) (?:" + "|".join(MOIS) + r")"
NOM = re.compile(r"(?<![\w'’])[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'’]+(?:\([a-zà-ÿ]+\)[a-zà-ÿ]*)*"
                 r"(?:-[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ'’]+(?:\([a-zà-ÿ]+\)[a-zà-ÿ]*)*)*")
AUSSI = re.compile(r"^\W*Et (?:bonne f[êe]te )?aussi\b", re.I | re.M)


def _date(m: re.Match) -> str:
    j, mo = re.search(r"(1er|1|[12]?\d|3[01]) (" + "|".join(MOIS) + ")", m.group(0)).groups()
    return f" §D{1 if j in ('1er', '1') else int(j)}_{MOIS.index(mo) + 1}§ "


UNE_DATE = r"§D\d+_\d+§"
NOM_SEUL = r"[A-ZÀ-ÖØ-Ý][\w'’-]*(?:\([a-zà-ÿ]+\)[\w'’-]*)*"


def nettoyer(t: str, renvois: list | None = None) -> str:
    t = re.sub(r"<ref[^>]*/>", "", t)
    t = re.sub(r"<ref[^>]*>.*?</ref>", "", t, flags=re.S)
    t = re.sub(r"<!--.*?-->", "", t, flags=re.S)
    # dates : {{date+|10 novembre}}, [[25 août#Célébrations|25 août]], [[13 avril]]
    t = re.sub(r"\{\{date\+?\|[^}]*\}\}", _date, t)
    t = re.sub(r"\[\[(?:" + DATE + r")[^\]]*\]\]", _date, t)
    t = re.sub(r"\b" + DATE + r"\b", _date, t)
    # {{page h'|X (homonymie)|Y}} -> Y ; {{page h'|X}} -> X ; {{où|Prénoms}} -> Prénoms
    t = re.sub(r"\{\{(?:page h'|où|Lien)[^|}]*\|(?:[^|}]*\|)?([^|}]*)\}\}", r"\1", t)
    t = re.sub(r"\{\{[^{}]*\}\}", " ", t)
    # [[cible|libellé]] -> libellé ; [[libellé]] -> libellé
    t = re.sub(r"\[\[[^\]|]*\|([^\]]*)\]\]", r"\1", t)
    t = re.sub(r"\[\[([^\]]*)\]\]", r"\1", t)
    t = t.replace("''", "")
    # « Léo (10 novembre) » : la page dit elle-même le jour de ce prénom-là.
    if renvois is not None:
        for nom, j, mo in re.findall(rf"({NOM_SEUL})[\s']*\(\s*(?:voir\s+(?:aussi\s+)?(?:le|les)?\s*)?§D(\d+)_(\d+)§\s*\)", t):
            renvois += [(n, (int(j), int(mo))) for n in developper(nom)]
    # « Clair (voir les 11 et 12 août) » : fêté un autre jour. On l'ôte avec
    # sa parenthèse.
    t = re.sub(rf"(?:{NOM_SEUL})?[\s']*\([^()]*{UNE_DATE}[^()]*\)", " ", t)
    # ce qui est entre parenthèses renvoie presque toujours ailleurs
    while True:
        u = re.sub(r"\([^()]*\)(?![a-zà-ÿ])", " ", t)
        if u == t:
            break
        t = u
    return t


def developper(nom: str) -> list[str]:
    """Gabriel(l)o -> Gabrielo, Gabriello ; Yan(n)is -> Yanis, Yannis."""
    m = re.search(r"\(([a-zà-ÿ]+)\)", nom)
    if not m:
        return [nom]
    return developper(nom[:m.start()] + nom[m.end():]) + developper(nom[:m.start()] + m.group(1) + nom[m.end():])


def noms(clause: str) -> list[str]:
    out: list[str] = []
    for n in NOM.findall(clause):
        out += developper(n)
    return out


def lire(section: str, renvois: list | None = None) -> list[tuple[str, int]]:
    """[(prénom, poids)] d'une section « Prénoms du jour ». Les renvois
    (« Léo (10 novembre) ») vont dans `renvois` : [(prénom, (jour, mois))]."""
    lignes = section.split("\n")[1:] if section.lstrip().startswith("=") else section.split("\n")
    texte = "\n".join(lignes)
    m = AUSSI.search(texte)
    parties = [(texte[:m.start()] if m else texte, 0), (texte[m.end():] if m else "", 2)]
    res: list[tuple[str, int]] = []
    for part, base in parties:
        for ligne in nettoyer(part, renvois).split("\n"):
            for clause in re.split(r";|\.(?=\s|$)", ligne):
                if re.search(UNE_DATE, clause) or not clause.strip():
                    continue
                clause = re.sub(r"^\W*(?:Bonne f[êe]te\s+)?(?:aux|à|au)?\s*:?\s*", "", clause.strip(), flags=re.I)
                tete, deux, variantes = clause.partition(":")
                # une ligne qui commence par « ses variantes… : » n'a pas de tête
                if re.match(r"(?:et\s+)?(?:à\s+)?(?:ses|leurs|son|sa)\b", tete.strip(), re.I) and deux:
                    res += [(n, base + 1) for n in noms(variantes)]
                    continue
                # seul le premier nom est la tête : « Bonne fête aux Jean et
                # à leurs formes féminines, Jeanne… » ne fête pas les Jeanne
                t = noms(tete)
                res += [(n, base) for n in t[:1]] + [(n, base + 1) for n in t[1:]]
                res += [(n, base + 1) for n in noms(variantes)]
    return res


DATE_B = re.compile(r"\{\{date[+-]?\|(1er|[12]?\d|3[01]) ?(" + "|".join(MOIS) + r")")


def jour(titre: str) -> tuple[int, int]:
    j, mo = titre.split(" ", 1)
    return (1 if j == "1er" else int(j), MOIS.index(mo) + 1)


def dates_b(section: str) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for j, mo in DATE_B.findall(section):
        d = (1 if j in ("1er", "1") else int(j), MOIS.index(mo) + 1)
        if d not in out:
            out.append(d)
    return out


def choisir(par: dict[int, set[str]] | None, b: list[tuple[int, int]]) -> tuple[tuple[int, int], str] | None:
    if par:
        p = min(par)
        js = {jour(t) for t in par[p]}
        if p <= 1:
            if len(js) == 1:
                (d,) = js
                if not b:
                    return d, "A"
                if d in b:
                    return d, "AB"
                return None              # les deux sources se contredisent
            if b and b[0] in js:
                return b[0], "AB"
    if b:
        a = {jour(t) for p in (par or {}) for t in par[p]}
        return b[0], "AB" if b[0] in a else "B"
    if par:
        p = min(par)
        if p == 2 and len(par[p]) == 1:
            (t,) = par[p]
            return jour(t), "A"
    return None


def main() -> None:
    jours = json.loads(ENTREE.read_text(encoding="utf-8"))
    pages_b = json.loads(ENTREE_B.read_text(encoding="utf-8")) if ENTREE_B.exists() else {}
    cands: dict[str, dict[int, set[str]]] = defaultdict(lambda: defaultdict(set))
    titre_de = {jour(t): t for t in jours}
    for titre, v in jours.items():
        if not v["section"]:
            continue
        renvois: list = []
        for nom, poids in lire(v["section"], renvois):
            cands[nom][poids].add(titre)
        # « Léo (10 novembre) » sur la page du 1er juin : comme une variante
        # sur la page du 10 novembre
        for nom, d in renvois:
            if d in titre_de:
                cands[nom][1].add(titre_de[d])

    fetes: dict[str, list] = {}
    egalites: list[str] = []
    for nom in sorted(set(cands) | set(pages_b)):
        b = dates_b(pages_b[nom]["section"]) if nom in pages_b else []
        r = choisir(cands.get(nom), b)
        if r:
            (j, mo), src = r
            fetes[nom] = [j, mo, src]
        elif nom in cands:
            egalites.append(f"{nom} : {dict((p, sorted(t)) for p, t in sorted(cands[nom].items()))} / B {b}")

    pages = json.loads(PAGES.read_text(encoding="utf-8")) if PAGES.exists() else {}
    for nom, (titre, saint) in CORRECTIONS.items():
        if pages and saint not in pages[titre]["texte"]:
            sys.exit(f"Correction {nom} : « {saint} » n'est pas cité dans la page du {titre}.")
        j, mo = jour(titre)
        fetes[nom] = [j, mo, "A"]

    SORTIE.write_text(json.dumps(dict(sorted(fetes.items())), ensure_ascii=False, separators=(",", ":")),
                      encoding="utf-8")
    print(f"{len(fetes)} prénoms avec un jour, {len(egalites)} écartés (doute) -> {SORTIE}")
    if "-v" in sys.argv:
        for e in egalites:
            print("  =", e)


if __name__ == "__main__":
    main()
