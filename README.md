# Eldritch Summoner (Wizard Subclass) — Foundry VTT module

Homebrew Eldritch Summoner arcane tradition for the dnd5e system (2014 rules). Feature text matches the revised subclass PDF (Nov 14, 2026).

**Requires:** Foundry VTT v14 and the dnd5e system 6.x (checked against 6.1.0).

## Install
1. If an older Eldritch Summoner module is installed, disable it and delete its folder first.
2. Unzip so you have a folder named `eldritch-summoner` (with `module.json` inside) in your Foundry `Data/modules/` directory.
3. Restart Foundry, open your world, and enable **Eldritch Summoner (Wizard Subclass)** under *Manage Modules*.
4. On a wizard's sheet, drag the *Eldritch Summoner* subclass from the **Eldritch Summoner** compendium (Homebrew folder). Characters who had the old version should remove the old subclass and features first, then add this one.

## How it plays
- **Eldritch Bond:** target your summon's token, then use *Create Eldritch Bond*. You get the Eldritch Bond effect (resistance to all damage, advantage on concentration saves) and the summon is marked.
- **Matching damage:** when you take damage while bonded, the module applies the same amount to your bonded summon's hit points and posts it in chat. If the damage is applied with your resistance ignored (the resistance toggle on the damage card), the summon takes none.
- **Range:** moving out of bond range switches the Eldritch Bond effect off until you're back in range. The range scales automatically (30/60/120/300 ft).
- **Bond ends** automatically when the summon's token is removed or it drops to 0 HP, or use *End Eldritch Bond*.
- **Enduring Bond:** creating a bond extends your concentration effect to 24 hours. *Maintain Concentration* spends a use of Eldritch Bond.
- **Empowered Summon:** after bonding, target the summon and use the matching *Empower* activity. Its effects are removed when the bond ends.

## Manual
- Summon Casting: cast from your own sheet and measure from the summon; mark its reaction used.
- Eldritch Summon Knowledge: add the Tasha's summon spells from your own compendium.
- The automation needs the summon's token and yours on the same scene to measure range.
