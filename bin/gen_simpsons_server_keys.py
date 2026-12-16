#!/usr/bin/env python3
"""Reads ../simpsonsPublicKeys.json and ../simpsonsPrivateKeys.json (for where each character's identity
statements are). Writes functions/simpsons_keys.json and functions/simpsons_homes.json.
Only includes the characters who have Hablo contact data."""
import json, os

DEMO_CHARACTERS = ['lisa', 'bart', 'homer', 'homer2', 'marge', 'maggie', 'milhouse', 'luann', 'ralph', 'nelson', 'lenny', 'carl', 'burns', 'smithers', 'krusty', 'sideshow', 'mel', 'seymore', 'amanda']

script_dir = os.path.dirname(os.path.abspath(__file__))
keys_path = os.path.join(script_dir, '..', '..', 'simpsonsPublicKeys.json')
out_path = os.path.join(script_dir, '..', 'functions', 'simpsons_keys.json')

with open(keys_path) as f:
    all_keys = json.load(f)

keys = {name: all_keys[name] for name in DEMO_CHARACTERS}

with open(out_path, 'w') as f:
    json.dump(keys, f, indent=2)
    f.write('\n')

print(f'Written: {out_path}')

with open(os.path.join(script_dir, '..', '..', 'simpsonsPrivateKeys.json')) as f:
    private_keys = json.load(f)
homes_path = os.path.join(script_dir, '..', 'functions', 'simpsons_homes.json')
with open(homes_path, 'w') as f:
    json.dump({name: private_keys[name]['home'] for name in DEMO_CHARACTERS}, f, indent=2)
    f.write('\n')
print(f'Written: {homes_path}')
