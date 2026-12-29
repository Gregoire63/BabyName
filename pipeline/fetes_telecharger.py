"""Télécharge la section « Prénoms du jour » des 366 pages de jours de Wikipédia FR.

Sortie : data/raw/wikipedia_prenoms_du_jour.json
  {"15 mars": {"revid": 123, "section": "=== Prénoms du jour ===\n…"}, …}
Le texte de chaque page reste chez Wikipédia : on ne garde que cette section,
avec l'identifiant de la révision lue, pour pouvoir la retrouver.
Lancer depuis le poste de Greg (Wikipédia n'est pas joignable côté cloud).
"""
from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SORTIE = ROOT / "data" / "raw" / "wikipedia_prenoms_du_jour.json"
# Seconde source : la section « Fête » des pages « Louise (prénom) ».
SORTIE_PRENOMS = ROOT / "data" / "raw" / "wikipedia_fete_des_prenoms.json"
CATALOGUE = ROOT / "app" / "public" / "data" / "catalogue.json"
N_PRENOMS = 4000   # les plus donnés : au-delà, presque aucun n'a de page
# Le texte complet des pages, pour relire sans retélécharger : local, hors git.
CACHE = ROOT / "data" / "build" / "wikipedia_jours.json"
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
        "septembre", "octobre", "novembre", "décembre"]
JOURS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
API = "https://fr.wikipedia.org/w/api.php"
UA = {"User-Agent": "babyNamed/1.0 (https://babynamed.fr; contact@babynamed.fr)"}
# « === Prénoms du jour === », « === {{où|Prénoms}} === », « ==== Prénoms ==== »…
TITRE = re.compile(r"^(=+)[^=\n]*Prénoms?[^=\n]*\1\s*$", re.M)
BONNE = re.compile(r"^.*Bonne f[êe]te\b", re.M | re.I)


def titres() -> list[str]:
    return [f"{'1er' if j == 1 else j} {m}" for m, n in zip(MOIS, JOURS) for j in range(1, n + 1)]


def section(texte: str) -> str | None:
    """La section des prénoms ; à défaut, le paragraphe « Bonne fête aux… »
    et ce qui le suit jusqu'au titre suivant."""
    m = TITRE.search(texte) or BONNE.search(texte)
    if not m:
        return None
    niveau = len(m.group(1)) if m.re is TITRE else 6
    suite = texte[m.end():]
    fin = re.search(rf"^={{2,{niveau}}}[^=]", suite, re.M)
    return (m.group(0) + suite[: fin.start() if fin else len(suite)]).strip()


TITRE_FETE = re.compile(r"^(=+)[^=\n]*F[êe]te[^=\n]*\1\s*$", re.M | re.I)
PHRASE_FETE = re.compile(r"^.*\bf[êe]t[ée]e?s?\b.*\{\{date.*$", re.M | re.I)


def section_fete(texte: str) -> str | None:
    """La section « Fête et saint patron » d'une page de prénom ; à défaut,
    les phrases « … est fêté le {{date|…}} »."""
    m = TITRE_FETE.search(texte)
    if m:
        niveau = len(m.group(1))
        suite = texte[m.end():]
        fin = re.search(rf"^={{2,{niveau}}}[^=]", suite, re.M)
        return (m.group(0) + suite[: fin.start() if fin else len(suite)]).strip()
    phrases = PHRASE_FETE.findall(texte)
    return "\n".join(phrases) if phrases else None


def lot(noms: list[str]) -> dict:
    q = {"action": "query", "prop": "revisions", "rvprop": "content|ids", "rvslots": "main",
         "titles": "|".join(noms), "format": "json", "formatversion": "2", "redirects": "1"}
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(q), headers=UA)
    for essai in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            print("  essai", essai + 1, e)
            time.sleep(5)
    raise SystemExit("Wikipédia injoignable")


def main() -> None:
    import sys
    tous = titres()
    pages: dict[str, dict] = {}
    if CACHE.exists() and "--frais" not in sys.argv:
        pages = json.loads(CACHE.read_text(encoding="utf-8"))
    if any(t not in pages for t in tous):
        for i in range(0, len(tous), 50):
            d = lot(tous[i:i + 50])
            for p in d["query"]["pages"]:
                rev = p["revisions"][0]
                pages[p["title"]] = {"revid": rev["revid"], "texte": rev["slots"]["main"]["content"]}
            time.sleep(1)
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(pages, ensure_ascii=False), encoding="utf-8")
    out = {t: {"revid": pages[t]["revid"], "section": section(pages[t]["texte"])} for t in tous if t in pages}
    prenoms_pages()
    manquants = [t for t in tous if t not in out]
    sans = [t for t in tous if t in out and not out[t]["section"]]
    SORTIE.write_text(json.dumps({t: out[t] for t in tous if t in out}, ensure_ascii=False, indent=1),
                      encoding="utf-8")
    print(f"{len(out)} pages lues, {len(sans)} sans « Prénoms du jour », {len(manquants)} introuvables -> {SORTIE}")
    if sans:
        print("  sans section :", ", ".join(sans))


def prenoms_pages() -> None:
    cat = json.loads(CATALOGUE.read_text(encoding="utf-8"))["cols"]
    ordre = sorted(range(len(cat["l"])), key=lambda i: -cat["n"][i])[:N_PRENOMS]
    noms = [cat["l"][i] for i in ordre]
    out: dict[str, dict] = {}
    for i in range(0, len(noms), 50):
        titres_ = [f"{n} (prénom)" for n in noms[i:i + 50]]
        d = lot(titres_)
        vers = {r["to"]: r["from"] for r in d["query"].get("redirects", [])}
        for p in d["query"]["pages"]:
            if p.get("missing") or "revisions" not in p:
                continue
            demande = vers.get(p["title"], p["title"])
            nom = demande.removesuffix(" (prénom)")
            rev = p["revisions"][0]
            sec = section_fete(rev["slots"]["main"]["content"])
            if sec:
                out[nom] = {"page": p["title"], "revid": rev["revid"], "section": sec}
        time.sleep(1)
    SORTIE_PRENOMS.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"pages de prénoms : {len(out)} sur {len(noms)} ont une section « Fête » -> {SORTIE_PRENOMS}")


if __name__ == "__main__":
    main()
