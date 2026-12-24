export const MODULE_ID = "quickened-hud";

export function getSetting(key) {
  return game.settings.get(MODULE_ID, key);
}

/** A register(key, data) function. Names and hints come from QHUD.Settings.<label>. */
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
    onChange: async mode => {
      await game.settings.set(MODULE_ID, "hidden", mode === "manual");
      onChange();
    },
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

  // Up to 0.3.0 the hotbar had two settings of its own: see migrateHotbar
  for ( const [key, initial] of [["macros", true], ["hideHotbar", false]] ) {
    game.settings.register(MODULE_ID, key, { scope: "client", config: false, type: Boolean, default: initial });
  }

  game.settings.register(MODULE_ID, "freePosition", {
    scope: "client", config: false, type: Object, default: { left: null, top: null }
  });
  game.settings.register(MODULE_ID, "hidden", {
    scope: "client", config: false, type: Boolean, default: false
  });
}

export function registerSystemSettings(system, onChange) {
  system.registerSettings?.(settingRegistrar(onChange));
}

export async function migrateHotbar() {
  const macros = getSetting("macros");
  const hidden = getSetting("hideHotbar");
  if ( macros && !hidden ) return;
  await game.settings.set(MODULE_ID, "hotbar", hidden ? "button" : "foundry");
  await game.settings.set(MODULE_ID, "macros", true);
  await game.settings.set(MODULE_ID, "hideHotbar", false);
}
