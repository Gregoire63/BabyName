#!/usr/bin/env python3
"""
Jeu de reference pour la cle de prononciation.
Lance : python3 pipeline/test_phonetique.py

Deux listes, et la seconde compte plus que la premiere : sur-regrouper
supprime un choix reel, sous-regrouper ne fait que conserver l'existant.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from phonetique import prononciation as p, regrouper

# Doivent se retrouver dans le meme groupe : graphies d'un meme son.
ENSEMBLE = [
    ("Maël", "Maëlle", "Maelle", "Mael"),
    ("Lyam", "Liam"),
    ("Théo", "Teo"),
    ("Noa", "Noah"),
    ("Léa", "Lea", "Leah"),
    ("Louna", "Lounna"),
    ("Sacha", "Sasha"),
    ("Mila", "Milla"),
    ("Gabriel", "Gabryel"),
    ("Nathan", "Natan"),
    ("Emma", "Ema"),
    ("Zoé", "Zoe"),
    ("Maya", "Maïa"),
    ("Enzo", "Enzzo"),
    ("Ayden", "Aiden"),
    ("Elyo", "Elio"),
    ("Anaé", "Anae"),
    ("Naël", "Nael", "Naelle"),
    ("Ilyan", "Ilian"),
    ("Célia", "Selia"),
    ("Kylian", "Kilian", "Killian"),
    ("Ella", "Ela", "Hella"),
    ("Nelya", "Nélya", "Nélia", "Nelia", "Nëlya", "Nellya"),
    ("Eliott", "Eliot", "Elliot", "Elliott"),
    ("Timéo", "Timeo"),
    ("Sofia", "Sophia"),
    ("Léna", "Lena"),
]

# Ne doivent SURTOUT PAS se retrouver ensemble.
DISTINCTS = [
    ("Lucas", "Luca"),          # le s final de Lucas se prononce
    ("Louna", "Luna"),          # « ou » n'est pas « u »
    ("Alice", "Alix"),          # alis / aliks
    ("Thomas", "Toma"),
    ("Louis", "Loïs"),          # le trema coupe
    ("Anaïs", "Anès"),
    ("Milla", "Camille"),
    ("Léa", "Léo"),
    ("Jean", "Jane"),
    ("Manon", "Manone"),
    ("Alexis", "Alex"),
    ("Noé", "Noa"),
    ("Sohan", "Sohane"),        # le -e final denasalise : /so.ɑ̃/ vs /so.an/
    ("Marie", "Maria"),
    ("Elsa", "Elise"),
    ("Ella", "Ayla"),       # /ɛla/ et /ajla/ : la regle « ai = e » ne vaut
    ("Eden", "Ayden"),      # pas pour les prenoms importes
    ("Eden", "Edem"),
    ("Léna", "Leyna"),
    ("Yanis", "Janis"),     # le j francais n'est pas le y : /ʒanis/ et /janis/
]

# Limites connues, assumees. Les lister vaut mieux que les ignorer.
LIMITES = [
    ("Théo", "Téo", "regroupes — mais Teo/Teho/Theo aussi, c'est voulu"),
    ("Nathan", "Natan", "regroupes"),
    ("Leyna", "Léna", "NON regroupes : « ey » n'est pas ramene a « e »"),
    ("Eythan", "Ethan", "NON regroupes, meme raison"),
]

ok = ko = 0
messages = []
for grp in ENSEMBLE:
    cles = {n: p(n) for n in grp}
    if len(set(cles.values())) == 1:
        ok += 1
    else:
        ko += 1
        messages.append(f"  PAS REGROUPES : {cles}")
for a, b in DISTINCTS:
    if p(a) != p(b):
        ok += 1
    else:
        ko += 1
        messages.append(f"  CONFONDUS : {a} et {b} -> {p(a)}")

# LES GROUPES DE LA PILE (regrouper) : plus larges, et le sexe compte.
def groupes(*noms):
    """noms : « Sacha:m:7580 », du plus donné au moins donné."""
    l = [dict(zip(("label", "sexe", "n"), x.split(":"))) for x in noms]
    for x in l:
        x["n"] = float(x["n"])
    return regrouper(sorted(l, key=lambda x: -x["n"]))

PILE_ENSEMBLE = [
    ("Sacha:m:7580", "Sasha:fm:2330"), ("Charlie:fm:7985", "Charly:m:2780"),
    ("Rayan:m:3025", "Rayane:m:610"), ("Ayden:m:5435", "Eyden:m:875"),
    ("Lucie:f:3115", "Lucy:f:570"), ("Tasnim:f:950", "Tasnime:f:315"),
    ("Kaylan:m:590", "Keylan:m:420"), ("Paul:m:5480", "Pol:m:35"),
    ("Marceau:m:6655", "Marso:m:20"), ("Margot:f:2750", "Margo:f:45"),
]
PILE_DISTINCTS = [
    ("Maël:m:8830", "Maëlle:f:1085"), ("Gabriel:m:13720", "Gabrielle:f:2650"),
    ("Valentin:m:3150", "Valentine:f:1825"), ("Marceau:m:6655", "Marco:m:265"),
    ("Neyla:f:950", "Nayla:f:880"), ("Leïla:f:885", "Layla:f:390"),
    ("Aya:f:2620", "Eya:f:195"), ("Nahil:m:1130", "Neil:m:180"),
    ("Kayline:f:55", "Ceylin:f:60"), ("Manon:f:900", "Manone:f:30"),
    ("Saül:m:175", "Sol:m:40"), ("Eden:m:8095", "Ayden:m:5435"),
]
for noms in PILE_ENSEMBLE:
    bon = len(set(groupes(*noms))) == 1
    ok += bon; ko += not bon
    if not bon: messages.append(f"  DEUX CARTES : {noms}")
for noms in PILE_DISTINCTS:
    bon = len(set(groupes(*noms))) == 2
    ok += bon; ko += not bon
    if not bon: messages.append(f"  UNE SEULE CARTE : {noms}")
# Un « é » final ne relie pas (Harrie, Arié), un mixte ne fait pas de pont.
g4 = groupes("Harry:m:465", "Arié:m:50", "Harrie:m:25")
g5 = groupes("Gabriel:m:13720", "Gabrielle:f:2650", "Gabryel:fm:100")
for bon, quoi in ((g4[0] != g4[1], "Harry et Arié"), (g5[0] == g5[2] != g5[1], "Gabryel entre Gabriel et Gabrielle")):
    ok += bon; ko += not bon
    if not bon: messages.append(f"  PONT : {quoi}")

print(f"{ok}/{ok+ko} corrects")
for m in messages:
    print(m)
print("\nlimites connues (non corrigees, biais prudent assume) :")
for a, b, pourquoi in LIMITES:
    print(f"  {a} ({p(a)}) et {b} ({p(b)}) : {pourquoi}")
sys.exit(1 if ko else 0)
