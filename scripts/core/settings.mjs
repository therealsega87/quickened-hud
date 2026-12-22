export const MODULE_ID = "quickened-hud";

/** Read one of the module's settings. */
export function getSetting(key) {
  return game.settings.get(MODULE_ID, key);
}

/**
 * A register(key, data) function for visible client settings, named from QHUD.Settings.<label>.
 * @param {Function} onChange  Called when the setting changes, unless data has its own onChange.
 */
function settingRegistrar(onChange) {
  return (key, data) => game.settings.register(MODULE_ID, key, {
    name: `QHUD.Settings.${data.label}.Name`,
    hint: `QHUD.Settings.${data.label}.Hint`,
    scope: "client",
    config: true,
    onChange,
    ...data
  });
}

/**
 * Register the core settings, plus the hidden ones (remembered free position, shown or hidden).
 * @param {Function} onChange  Called when a visible setting changes.
 */
export function registerSettings(onChange) {
  const s = settingRegistrar(onChange);

  s("position", {
    label: "Position",
    type: String,
    default: "bottom",
    choices: {
      bottom: "QHUD.Settings.Position.Bottom",
      top: "QHUD.Settings.Position.Top",
      free: "QHUD.Settings.Position.Free"
    }
  });

  s("show", {
    label: "Show",
    type: String,
    default: "selected",
    choices: {
      selected: "QHUD.Settings.Show.Selected",
      combat: "QHUD.Settings.Show.Combat",
      manual: "QHUD.Settings.Show.Manual"
    }
  });

  s("exploration", { label: "Exploration", type: Boolean, default: true });

  s("hoverDelay", {
    label: "HoverDelay",
    type: Number,
    default: 150,
    range: { min: 100, max: 400, step: 25 }
  });

  s("keyHints", { label: "KeyHints", type: Boolean, default: true });

  s("reactionsInBar", { label: "ReactionsInBar", type: Boolean, default: false });

  s("hotbar", {
    label: "Hotbar",
    type: String,
    default: "inside",
    choices: {
      inside: "QHUD.Settings.Hotbar.Inside",
      button: "QHUD.Settings.Hotbar.Button",
      foundry: "QHUD.Settings.Hotbar.Foundry"
    }
  });

  // Up to 0.3.0 the hotbar had two settings of its own: read once by migrateHotbar
  for ( const [key, initial] of [["macros", true], ["hideHotbar", false]] ) {
    game.settings.register(MODULE_ID, key, { scope: "client", config: false, type: Boolean, default: initial });
  }

  // Not shown in the settings window
  game.settings.register(MODULE_ID, "freePosition", {
    scope: "client", config: false, type: Object, default: { left: null, top: null }
  });
  game.settings.register(MODULE_ID, "hidden", {
    scope: "client", config: false, type: Boolean, default: false
  });
}

/**
 * Register the settings of the world's game system (its manifest's registerSettings), after the core ones.
 * @param {object} system      The system manifest.
 * @param {Function} onChange
 */
export function registerSystemSettings(system, onChange) {
  system?.registerSettings?.(settingRegistrar(onChange));
}

/** Carry over the hotbar choices made up to 0.3.0. */
export async function migrateHotbar() {
  const macros = game.settings.get(MODULE_ID, "macros");
  const hidden = game.settings.get(MODULE_ID, "hideHotbar");
  if ( macros && !hidden ) return;
  await game.settings.set(MODULE_ID, "hotbar", hidden ? "button" : "foundry");
  await game.settings.set(MODULE_ID, "macros", true);
  await game.settings.set(MODULE_ID, "hideHotbar", false);
}
