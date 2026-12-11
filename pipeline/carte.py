#!/usr/bin/env python3
"""
La carte des prénoms : le prénom le plus donné, fille et garçon, chaque année
depuis 1900, en France, par région et par département.

Entrées (data/raw/insee_geo/, téléchargées à la main, voir data/raw/PROVENANCE.md) :
  prenoms-2025-{nat,reg,dpt}.csv.gz (CSV officiels de l'INSEE, gzippés)
      INSEE, Fichier des prénoms, millésime 2025 (Licence Ouverte) :
      sexe;prenom;periode;<zone>;valeur;rang
  regions-1000m.geojson, departements-1000m.geojson
      Etalab, contours administratifs 2025, simplifiés à 1 000 m (Licence Ouverte)

Pas de niveau commune : l'INSEE ne publie pas les prénoms par commune (secret
statistique), et rien d'ouvert ne les donne.

Sorties (app/public/data/carte/) :
  fr.json      { annees:[1900,2025], noms:[...], zones:{ "FR":{...}, "r84":{...}, "d01":{...} } }
               par zone : { nom, niveau, parent, a: { "<an>": [[i,n,i,n,i,n],[i,n,i,n,i,n]] } }
               a[an][0] = filles, a[an][1] = garçons : les trois premiers, i = index dans
               noms, n = naissances (arrondies par l'INSEE). Une année sans données : absente.
  fr-regions.geojson, fr-departements.geojson   contours, coordonnées à 4 décimales
"""
from __future__ import annotations
import json, sys
from pathlib import Path
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
from build_metrics import titlecase_fr

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "insee_geo"
OUT = ROOT / "app" / "public" / "data" / "carte"
TOP = 10


def lire(fichier: str, zone: str | None) -> pd.DataFrame:
    d = pd.read_csv(RAW / fichier, sep=";", dtype=str, keep_default_na=False)
    d = d[~d["prenom"].str.startswith("_")]
    d["valeur"] = pd.to_numeric(d["valeur"], errors="coerce").fillna(0).astype(int)
    d = d[(d["valeur"] > 0) & d["periode"].str.fullmatch(r"\d{4}")]
    d["zone"] = "FR" if zone is None else d[zone]
    return d[["sexe", "prenom", "periode", "zone", "valeur"]]


def arrondir(geo):
    if isinstance(geo, list):
        if geo and isinstance(geo[0], (int, float)):
            return [round(geo[0], 4), round(geo[1], 4)]
        return [arrondir(g) for g in geo]
    return geo


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    regs = json.loads((RAW / "regions-1000m.geojson").read_text(encoding="utf-8"))
    dpts = json.loads((RAW / "departements-1000m.geojson").read_text(encoding="utf-8"))
    nom_reg = {f["properties"]["code"]: f["properties"]["nom"] for f in regs["features"]}
    dpt_info = {f["properties"]["code"]: f["properties"] for f in dpts["features"]}

    tout = pd.concat([
        lire("prenoms-2025-nat.csv.gz", None),
        lire("prenoms-2025-reg.csv.gz", "reg").assign(zone=lambda x: "r" + x["zone"]),
        lire("prenoms-2025-dpt.csv.gz", "dpt").assign(zone=lambda x: "d" + x["zone"]),
    ])
    tout = tout[~tout["zone"].isin(["dXX", "rXX"])]
    # A egalite (l'INSEE arrondit a 5), le prenom le plus donne en France cette annee-la passe
    # devant, pas le premier dans l'ordre alphabetique : en 2025, Ambre gagnait 11 departements
    # sur des egalites, rien que par son A.
    nat = tout[tout["zone"] == "FR"][["sexe", "prenom", "periode", "valeur"]].rename(columns={"valeur": "nat"})
    tout = tout.merge(nat, on=["sexe", "prenom", "periode"], how="left").fillna({"nat": 0})
    tout = tout.sort_values(["zone", "periode", "sexe", "valeur", "nat", "prenom"],
                            ascending=[True, True, True, False, False, True])
    top = tout.groupby(["zone", "periode", "sexe"], sort=False).head(TOP)

    noms: list[str] = []
    index: dict[str, int] = {}
    def idx(p: str) -> int:
        if p not in index:
            index[p] = len(noms)
            noms.append(titlecase_fr(p))
        return index[p]

    zones: dict[str, dict] = {"FR": {"nom": "France", "niveau": 0, "parent": None, "a": {}}}
    for code, nom in nom_reg.items():
        zones["r" + code] = {"nom": nom, "niveau": 1, "parent": "FR", "a": {}}
    for code, p in dpt_info.items():
        zones["d" + code] = {"nom": p["nom"], "niveau": 2, "parent": "r" + p["region"], "a": {}}

    # fr.json : le seul prenom en tete (couleurs, etiquettes) ; fr/<zone>.json : le top, charge au clic
    detail: dict[str, dict] = {}
    for (zone, an, sexe), g in top.groupby(["zone", "periode", "sexe"], sort=False):
        if zone not in zones:
            continue
        ps, vs = list(g["prenom"]), [int(v) for v in g["valeur"]]
        s = 0 if sexe == "2" else 1
        zones[zone]["a"].setdefault(an, [[], []])[s] = [idx(ps[0]), vs[0]]
        detail.setdefault(zone, {}).setdefault(an, [[], []])[s] = [x for p, v in zip(ps, vs) for x in (titlecase_fr(p), v)]

    annees = sorted(tout["periode"].unique())
    for z in [z for z, v in zones.items() if not v["a"]]:
        del zones[z]
    sortie = {"source": "INSEE, Fichier des prénoms, millésime 2025 (Licence Ouverte) ; contours Etalab 2025",
              "annees": [int(annees[0]), int(annees[-1])], "noms": noms, "zones": zones}
    (OUT / "fr.json").write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT / "fr").mkdir(exist_ok=True)
    for zone, a in detail.items():
        if zone in zones:
            (OUT / "fr" / f"{zone}.json").write_text(json.dumps({"a": a}, ensure_ascii=False, separators=(",", ":")),
                                                   encoding="utf-8")

    for src, dst, champs in ((regs, "fr-regions.geojson", ("code", "nom")),
                             (dpts, "fr-departements.geojson", ("code", "nom", "region"))):
        garder = {z[1:] for z in zones if z != "FR"}
        feats = [{"type": "Feature", "properties": {k: f["properties"][k] for k in champs},
                  "geometry": {"type": f["geometry"]["type"], "coordinates": arrondir(f["geometry"]["coordinates"])}}
                 for f in src["features"] if f["properties"]["code"] in garder]
        (OUT / dst).write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False,
                                          separators=(",", ":")), encoding="utf-8")
    vides = [z for z, v in zones.items() if not v["a"]]
    for z in vides:
        del zones[z]
    print(f"{len(zones)} zones, {len(noms)} prénoms, {annees[0]}-{annees[-1]} ; zones sans données : {vides}")


if __name__ == "__main__":
    main()