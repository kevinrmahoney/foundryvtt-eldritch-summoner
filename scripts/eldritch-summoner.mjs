/**
 * Eldritch Summoner — helper script (works on Foundry v12 / dnd5e 4.x and Foundry v14 / dnd5e 6.x).
 *
 *  1. Create / End Eldritch Bond: stores the bonded summon, applies the Eldritch Bond effect to the wizard,
 *     and marks the summon. Ending the bond removes both, plus any Empowered Summon effects.
 *  2. Matching damage: each time the wizard takes damage while bonded and in range, the bonded summon takes the
 *     same amount straight to its hit points. If the damage was applied with resistance ignored, it takes none.
 *  3. Range: moving either token toggles the wizard's Eldritch Bond effect on or off with the bond range.
 *  4. The bond ends when the summon's token is removed or the summon drops to 0 hit points.
 *  5. Enduring Bond: extends the wizard's concentration effect to 24 hours when a bond is created, and links
 *     Maintain Concentration to Eldritch Bond's uses.
 */

const MODULE_ID = "eldritch-summoner";
const BOND_ITEM = "eldritch-bond";

/* -------------------------------------------- */
/*  Helpers                                     */
/* -------------------------------------------- */

/** Whether this client should handle a shared event (one client only). */
function isResponsible(actor) {
  const gm = game.users.activeGM;
  if ( gm ) return gm.isSelf;
  return actor?.isOwner ?? false;
}

function getBond(actor) {
  return actor?.getFlag(MODULE_ID, "bond") ?? null;
}

function summonActor(bond) {
  if ( !bond?.actorUuid ) return null;
  try { return fromUuidSync(bond.actorUuid); } catch(err) { return null; }
}

function summonToken(bond) {
  if ( !bond?.tokenUuid ) return null;
  try { return fromUuidSync(bond.tokenUuid); } catch(err) { return null; }
}

function bondRange(actor) {
  const scale = actor.system.scale?.["eldritch-summoner"]?.["bond-range"];
  return Number(scale?.value ?? scale ?? 30) || 30;
}

function selfEffect(actor) {
  return actor.effects.find(e => e.getFlag(MODULE_ID, "role") === "self");
}

function isUnbounded(summon) {
  return summon?.effects.some(e => e.getFlag(MODULE_ID, "unbounded")) ?? false;
}

/** Distance in feet between the wizard's token and the summon's token, or null if it can't be measured. */
function bondDistance(actor, bond) {
  const tokenDoc = summonToken(bond);
  const wizard = actor.getActiveTokens(false, true).find(t => t.parent?.id === tokenDoc?.parent?.id);
  if ( !tokenDoc || !wizard ) return null;
  if ( !canvas?.ready || canvas.scene?.id !== tokenDoc.parent?.id ) return null;
  const a = wizard.object?.center ?? { x: wizard.x, y: wizard.y };
  const b = tokenDoc.object?.center ?? { x: tokenDoc.x, y: tokenDoc.y };
  try {
    return canvas.grid.measurePath([a, b]).distance;
  } catch(err) {
    return null;
  }
}

/** Is the bond active (not dormant)? */
function inRange(actor, bond) {
  const summon = summonActor(bond);
  if ( isUnbounded(summon) ) return true;
  const distance = bondDistance(actor, bond);
  if ( distance === null ) return true; // Can't measure (e.g. not on the viewed scene): leave as is.
  return distance <= bondRange(actor);
}

async function chat(actor, content) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${content}</p>` });
}

/* -------------------------------------------- */
/*  Creating and ending the bond                */
/* -------------------------------------------- */

async function createBond(actor, item) {
  const target = game.user.targets.first();
  const summon = target?.actor;
  if ( !summon || summon === actor ) {
    await item.update({ "system.uses.spent": Math.max(0, (item.system.uses.spent ?? 1) - 1) });
    return ui.notifications.warn("Eldritch Bond: target your summon's token first. No use was spent.");
  }
  await endBond(actor, { silent: true });

  const bond = { actorUuid: summon.uuid, tokenUuid: target.document.uuid, name: target.document.name };
  await actor.setFlag(MODULE_ID, "bond", bond);

  // Wizard's Eldritch Bond effect.
  const template = item.effects.find(e => e.getFlag(MODULE_ID, "role") === "self");
  if ( template ) {
    const data = template.toObject();
    delete data._id;
    data.origin = item.uuid;
    data.disabled = !inRange(actor, bond);
    await actor.createEmbeddedDocuments("ActiveEffect", [data]);
  }

  // Mark the summon.
  const marker = item.effects.find(e => e.getFlag(MODULE_ID, "role") === "summon");
  if ( marker ) {
    const data = marker.toObject();
    delete data._id;
    data.origin = item.uuid;
    foundry.utils.setProperty(data, `flags.${MODULE_ID}.wizard`, actor.uuid);
    try {
      await summon.createEmbeddedDocuments("ActiveEffect", [data]);
    } catch(err) {
      ui.notifications.warn(`Eldritch Bond: couldn't mark ${bond.name}. Ask the GM to give you ownership of it.`);
    }
  }

  await extendConcentration(actor);
  await chat(actor, `<strong>Eldritch Bond:</strong> ${actor.name} bonds with ${bond.name}.`);
}

async function endBond(actor, { silent=false, reason="" }={}) {
  const bond = getBond(actor);
  if ( !bond ) return;
  await actor.unsetFlag(MODULE_ID, "bond");
  const own = actor.effects.filter(e => e.getFlag(MODULE_ID, "role") === "self").map(e => e.id);
  if ( own.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", own);

  const summon = summonActor(bond);
  if ( summon?.isOwner ) {
    const ids = summon.effects.filter(e => {
      const role = e.getFlag(MODULE_ID, "role");
      return (role === "summon") || (role === "empower");
    }).map(e => e.id);
    if ( ids.length ) await summon.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
  if ( !silent ) await chat(actor, `<strong>Eldritch Bond</strong> with ${bond.name} ends${reason ? ` (${reason})` : ""}.`);
}

/** Enduring Bond: concentration on the summoning spell can last up to 24 hours. */
async function extendConcentration(actor) {
  if ( !actor.items.some(i => i.system.identifier === "enduring-bond") ) return;
  for ( const effect of actor.concentration?.effects ?? [] ) {
    const duration = effect.toObject().duration ?? {};
    const update = ("seconds" in duration)
      ? { "duration.seconds": 86400, "duration.rounds": null, "duration.turns": null }
      : { "duration.value": 86400, "duration.units": "seconds" };
    try { await effect.update(update); } catch(err) { console.warn(`${MODULE_ID} | Couldn't extend concentration`, err); }
  }
}

/* -------------------------------------------- */
/*  Activity hooks                              */
/* -------------------------------------------- */

Hooks.on("dnd5e.postUseActivity", (activity) => {
  const item = activity.item;
  const action = item?.getFlag(MODULE_ID, "actions")?.[activity.id];
  if ( !action || !item.actor?.isOwner ) return;
  if ( action === "bond" ) createBond(item.actor, item);
  else if ( action === "endBond" ) endBond(item.actor, { reason: "ended by choice" });
});

/* -------------------------------------------- */
/*  Matching damage                             */
/* -------------------------------------------- */

function resistanceIgnored(options) {
  const ignore = options?.ignore;
  if ( !ignore || (typeof ignore !== "object") ) return false; // `true` = a typed-in number, not ignored resistance.
  const r = ignore.resistance;
  return (r === true) || ((r instanceof Set) && (r.size > 0)) || (Array.isArray(r) && r.length > 0);
}

Hooks.on("dnd5e.applyDamage", async (actor, amount, options) => {
  if ( !(amount > 0) ) return;
  const bond = getBond(actor);
  if ( !bond ) return;
  const effect = selfEffect(actor);
  if ( !effect || effect.disabled ) return; // Out of range: no effect.
  const summon = summonActor(bond);
  if ( !summon ) return endBond(actor, { reason: "summon is gone" });

  if ( resistanceIgnored(options) ) {
    return chat(actor, `<strong>Eldritch Bond:</strong> that damage ignored ${actor.name}'s resistance, so `
      + `${bond.name} takes none of it.`);
  }

  const hp = summon.system.attributes.hp;
  const value = Math.max(0, hp.value - amount);
  if ( summon.isOwner ) {
    await summon.update({ "system.attributes.hp.value": value });
    await chat(actor, `<strong>Eldritch Bond:</strong> ${bond.name} takes ${amount} damage (${hp.value} → ${value} HP).`);
  } else {
    await chat(actor, `<strong>Eldritch Bond:</strong> ${bond.name} takes ${amount} damage. GM: apply it to its hit `
      + `points directly.`);
  }
});

/* -------------------------------------------- */
/*  Bond ends: summon removed or at 0 HP        */
/* -------------------------------------------- */

function bondedWizards(predicate) {
  return game.actors.filter(a => { const b = getBond(a); return b && predicate(b); });
}

Hooks.on("deleteToken", (tokenDoc) => {
  for ( const wizard of bondedWizards(b => b.tokenUuid === tokenDoc.uuid) ) {
    if ( isResponsible(wizard) ) endBond(wizard, { reason: `${tokenDoc.name} disappeared` });
  }
});

Hooks.on("updateActor", (actor, changes) => {
  const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  if ( hp === undefined || hp > 0 ) return;
  for ( const wizard of bondedWizards(b => b.actorUuid === actor.uuid) ) {
    if ( isResponsible(wizard) ) endBond(wizard, { reason: `${actor.name} dropped to 0 hit points` });
  }
});

/* -------------------------------------------- */
/*  Range: toggle the effect as tokens move     */
/* -------------------------------------------- */

async function refreshRange(wizard) {
  const bond = getBond(wizard);
  const effect = selfEffect(wizard);
  if ( !bond || !effect ) return;
  const active = inRange(wizard, bond);
  if ( effect.disabled === !active ) return;
  await effect.update({ disabled: !active });
  await chat(wizard, `<strong>Eldritch Bond:</strong> ${bond.name} is ${active ? "back within range" : "out of range"}`
    + `${active ? "" : "; the bond has no effect until it returns"}.`);
}

Hooks.on("updateToken", (tokenDoc, changes) => {
  if ( !("x" in changes) && !("y" in changes) ) return;
  // Wait for the move to finish before measuring.
  setTimeout(() => {
    const moved = tokenDoc.actor;
    const wizards = new Set(bondedWizards(b => b.tokenUuid === tokenDoc.uuid));
    if ( moved && getBond(moved) ) wizards.add(moved);
    for ( const wizard of wizards ) if ( isResponsible(wizard) ) refreshRange(wizard);
  }, 500);
});

/* -------------------------------------------- */
/*  Enduring Bond: spend Eldritch Bond uses     */
/* -------------------------------------------- */

async function linkActor(actor) {
  if ( !actor?.isOwner ) return;
  const pool = actor.items.find(i => i.system.identifier === BOND_ITEM);
  if ( !pool ) return;
  const updates = [];
  for ( const item of actor.items ) {
    if ( item.getFlag(MODULE_ID, "pool") !== BOND_ITEM ) continue;
    const update = {};
    for ( const activity of item.system.activities ?? [] ) {
      const targets = activity.toObject().consumption?.targets ?? [];
      let changed = false;
      for ( const target of targets ) {
        if ( target.type !== "itemUses" ) continue;
        if ( target.target && actor.items.has(target.target) ) continue;
        target.target = pool.id;
        changed = true;
      }
      if ( changed ) update[`system.activities.${activity.id}.consumption.targets`] = targets;
    }
    if ( !foundry.utils.isEmpty(update) ) updates.push({ _id: item.id, ...update });
  }
  if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
}

Hooks.on("createItem", (item, options, userId) => {
  if ( userId !== game.user.id || item.parent?.documentName !== "Actor" ) return;
  if ( (item.system.identifier === BOND_ITEM) || item.getFlag(MODULE_ID, "pool") ) {
    setTimeout(() => linkActor(item.parent), 250);
  }
});

Hooks.once("ready", () => {
  for ( const actor of game.actors ) {
    if ( actor.isOwner && actor.items.some(i => i.getFlag(MODULE_ID, "pool")) ) linkActor(actor);
  }
});
