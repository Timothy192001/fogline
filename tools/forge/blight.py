# Blighthold's medieval painters for the forge (opt-in: a recipe with "style": "blight").
#
# mh_body.py imports this module in place of trench.py for Blighthold recipes; WW1 recipes never load it, so
# their output is unchanged. The painting machinery (cloth shading, mud, grime, weather, dead skin, wounds, eyes,
# hair) is trench.py's; this module supplies medieval settings and adds a few medieval finishes on top:
#
#   clothes:  natural-dyed wool and linen (undyed, walnut brown, madder red, woad blue, weld yellow, lichen green,
#             greys), a leather belt and nothing else of the WW1 kit (no pockets, webbing, pouches, haversack).
#   legs:     wool hose with leg wraps (wound strips) in the hose colour, from ankle to below the knee.
#   shoes:    turnshoes / boots in dark or tan leather.
#   people:   weather and soot from hearth smoke; the dead keep trench's decay, tears, wounds and blood.
#
# Recipe settings under "blight" (all optional, see DEFAULT). Any trench setting can also be given there.
import trench
from trench import *  # noqa: F401,F403  (the same painter functions mh_body calls)
from recipe import R

# natural-dye palette (named so recipes stay readable)
DYES = {
    'undyed': '#8a7d66', 'linen': '#b9ad93', 'walnut': '#5a4330', 'madder': '#6a2a20', 'madder_faded': '#7a4034',
    'woad': '#3d4f66', 'woad_faded': '#5e6c7c', 'weld': '#a08a3e', 'lichen': '#5f6447', 'grey': '#6b6a63',
    'black': '#2c2a28', 'russet': '#6e4a33',
}
LEATHER = {'dark': '#2a1f17', 'tan': '#5b3f28', 'worn': '#4a3a2c'}

DEFAULT = {
    'kind': 'villager',       # villager | watch | dead (dead = trench's zombie painting)
    'cloth': 'undyed',        # main garment (tunic / gown): a DYES name or #hex
    'hose': 'walnut',         # legs and leg wraps
    'shoes': 'dark',          # LEATHER name or #hex
    'mud': 0.35,              # village lanes, not trenches
    'grime': 0.3,
    'soot': 0.2,              # hearth smoke on face and hands (adds to grime)
    'weather': 0.5,
    'stubble': 0.0,
    'seed': 1,
    # dead only (trench's names)
    'skin': '#8a8a78', 'decay': 0.6, 'tears': 0.3, 'wounds': 5, 'blood': 0.5,
}


def colour(v, table):
    return table.get(v, v)


def to_trench(b):
    """Blighthold settings -> the trench settings the shared painters read."""
    t = dict(b)
    t['kind'] = 'zombie' if b['kind'] == 'dead' else 'soldier'
    if b['kind'] != 'dead':  # trench tears any garment with tears > 0: the living wear whole clothes
        t['tears'] = 0; t['wounds'] = 0; t['blood'] = 0
    t['uniform'] = colour(b['cloth'], DYES)
    t['puttees'] = colour(b['hose'], DYES)       # trench's wrapped strips = medieval leg wraps
    t['boots'] = colour(b['shoes'], LEATHER)
    t['grime'] = min(1.0, b['grime'] + b['soot'] * 0.6)
    # no WW1 kit: plain garment, just a leather belt
    for k in ('tunic', 'pouches', 'braces', 'haversack', 'bottle', 'bayonet', 'tool'):
        t[k] = False
    t['webbing'] = 'none'
    t['belt'] = b.get('belt', True)
    return t


def settings_blight(recipe):
    b = dict(DEFAULT); b.update(recipe.get('blight') or {}); return b


# The shared painters read recipe['trench'] through trench.settings(R): fill it from the Blighthold settings
# once, when this module is loaded for a Blighthold recipe.
if R.get('style') == 'blight':
    R['trench'] = to_trench(settings_blight(R))
