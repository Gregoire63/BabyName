#!/usr/bin/env python3
"""
La liste des prenoms dont le SENS n'a d'autre source que Claude (src_signification
= "claude" dans data/build/prenoms_final.csv) : ni saisie relue, ni Wiktionnaire,
ni prenom compose. Wikidata ne donne que la langue d'usage, jamais le sens.

Le 06/12/2026, 3 746 des 5 318 fiches indexables etaient dans ce cas (70 %).
Google sanctionne le contenu produit a grande echelle : ces fiches doivent
montrer une vraie demande pour rester indexees (scripts/indexation.mjs,
SEUIL_DEMANDE_LLM). Relancer apres merge_enrichissement.py : une saisie dans
enrich_manuel.jsonl fait sortir le prenom de la liste.

Sortie : app/scripts/donnees/sens-llm.json  {"source": ..., "labels": [...]}
"""
from __future__ import annotations
import json
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "build" / "prenoms_final.csv"
OUT = ROOT / "app" / "scripts" / "donnees" / "sens-llm.json"

d = pd.read_csv(SRC, dtype=str)
labels = sorted(d.loc[d["src_signification"] == "claude", "label"].dropna().unique().tolist())
OUT.write_text(json.dumps({"source": "data/build/prenoms_final.csv (src_signification = claude)",
                           "labels": labels}, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
print(f"{len(labels)} prenoms au sens ecrit par Claude seul -> {OUT}")