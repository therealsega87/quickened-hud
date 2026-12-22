/**
 * The bar itself: one floating element above the canvas, never inside Foundry's interface layout.
 *
 * This file knows nothing about any game system. What goes in the columns, what the buttons open
 * and how an item is used all come from the system adapter (see ADAPTERS.md).
 */
import { MODULE_ID, getSetting } from "./settings.mjs";
import { getCombatant, getEconomy, isActorsTurn, toggleSpent } from "./economy.mjs";
import { Flyout } from "./flyout.mjs";
import { accentColor, getAppearance, isLightTheme, placeCorners } from "./appearance.mjs";
import { chooseOffer, currentOffer, releaseHiddenOffers } from "./offers.mjs";
import { dropOrphanTooltip, esc, flyoutHeader, keyHints, t } from "./helpers.mjs";
import { activateMacros, buildMacroFlyout, clickHotbar, macroMode, renderMacroRow, syncHotbar } from "./macros.mjs";
import { buildCreatureFlyout, getCreatures, highlightToken } from "./creatures.mjs";
import { placeBar } from "./placement.mjs";

/** Slots a column shows before the rest go to a "More" flyout, when the adapter does not say. */
const DEFAULT_VISIBLE = 2;

export class QuickenedHud {
  /**
   * @param {SystemAdapter} adapter
   */
  constructor(adapter) {
    this.adapter = adapter;
    this.element = document.createElement("div");
    this.element.id = "quickened-hud";
    this.element.className = "qhud themed theme-dark";
    this.element.dataset.system = adapter.id;
    this.element.hidden = true;
    document.body.append(this.element);

    /** @type {Actor|null} */
    this.actor = null;
    /** Column entries of the last render, for the "More" flyouts. */
    this._columns = null;
    /** The creature chosen in the picker during combat, until the turn changes. */
    this._picked = null;
    /** The last creature the GM's bar showed in this combat. */
    this._lastCreature = null;
    /** Out of combat, show the full bar instead of the exploration one? Until the next combat. */
    this._fullBar = false;
    /** Is the exploration bar showing? */
    this._exploring = false;
    /** How many entries of each column the last render put on the bar. */
    this._shown = {};
    /** What the adapter reported about the actor at the last render. */
    this._state = {};

    this.flyout = new Flyout({
      build: id => this.#buildFlyout(id),
      onClick: (ev) => this.#onFlyoutClick(ev)
    });
    this.flyout.element.dataset.system = adapter.id;

    for ( const el of [this.element, this.flyout.element] ) activateMacros(el);
    // The scene list or sidebar may have opened since the last redraw
    for ( const el of [this.element, this.flyout.element] ) el.addEventListener("pointerenter", placeCorners);

    this.render = foundry.utils.debounce(this.#render.bind(this), 50);
    this.#activateListeners();
    window.addEventListener("resize", foundry.utils.debounce(() => this.#position(), 100));
  }

  /**
   * Is the bar on screen and showing this actor?
   * @param {Actor} actor
   */
  isShowing(actor) {
    if ( this.element.hidden || !this.actor || !actor ) return false;
    return (this.actor === actor) || (this.actor.uuid === actor.uuid);
  }

  /** Helpers handed to the adapter when it builds HTML for the bar or a flyout. */
  get helpers() {
    return {
      esc, t,
      header: flyoutHeader,
      keyHints,
      state: this._state,
      exploring: this._exploring,
      tooltip: (entry, direction) => this.#tooltip(entry, direction),
      slotClass: entry => this.#slotClass(entry)
    };
  }

  /* -------------------------------------------- */
  /*  Which actor                                 */
  /* -------------------------------------------- */

  /** The actor the bar should show, or null to hide it. */
  #resolveActor() {
    const show = getSetting("show");
    if ( getSetting("hidden") ) return null;
    const controlled = canvas.tokens?.controlled ?? [];
    let actor = controlled.at(-1)?.actor ?? null;
    const combat = game.combat?.started ? game.combat : null;
    // A creature picked during combat stays until the turn changes or a token is selected
    if ( actor || (this._picked?.turn !== this.#turnKey()) ) this._picked = null;
    actor ??= this._picked?.actor ?? null;
    if ( !actor && !game.user.isGM ) actor = game.user.character ?? null;
    // The GM with nothing selected follows the turn. While a player acts, the last creature stays
    // on a resting bar, with its reactions and legendary actions
    if ( !actor && combat && game.user.isGM ) {
      const current = combat.combatant?.actor;
      if ( current && !current.hasPlayerOwner ) actor = current;
      else {
        const creatures = getCreatures(this.adapter).filter(c => !c.combatant?.isDefeated);
        actor = (creatures.find(c => c.actor.uuid === this._lastCreature) ?? creatures[0])?.actor ?? null;
      }
    }
    if ( game.user.isGM && combat && actor && !actor.hasPlayerOwner ) this._lastCreature = actor.uuid;
    if ( !actor || !actor.isOwner ) return null;
    if ( !this.adapter.isSupportedActor(actor) ) return null;
    if ( (show === "combat") && !getCombatant(actor) ) return null;
    return actor;
  }

  /** Identifies the current turn. */
  #turnKey() {
    const c = game.combat;
    return c?.started ? `${c.id}.${c.round}.${c.turn}` : null;
  }

  /** The token of the creature on the bar, on the current scene. */
  get #token() {
    return this.actor?.token ?? this.actor?.getActiveTokens?.(false, true)[0] ?? null;
  }

  /** Show a creature chosen in the picker, and center the map on it. */
  #pick(tokenId) {
    const token = canvas.scene?.tokens.get(tokenId);
    if ( !token?.actor ) return;
    const turn = this.#turnKey();
    // In combat nothing is selected, so the bar goes back to following the turn by itself
    if ( turn ) {
      this._picked = { actor: token.actor, turn };
      canvas.tokens.releaseAll();
    }
    else token.object?.control({ releaseOthers: true });
    if ( token.object ) canvas.animatePan({ ...token.object.center, duration: 250 });
    this.render();
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  #render() {
    const actor = this.#resolveActor();
    this.actor = actor;
    if ( !actor ) {
      this.element.hidden = true;
      syncHotbar(false);
      this.flyout.close();
      clearInterval(this._countdown);
      // Nothing on the bar: every reaction window the adapter hid must come back
      this.adapter.afterRender?.(null);
      releaseHiddenOffers();
      return;
    }
    const state = this.adapter.getState?.(actor) ?? {};
    // The automation's own prompt comes first: its window has a countdown running
    const offer = state.prompt ? null : currentOffer(actor);
    if ( offer ) state.prompt = {
      column: this.adapter.promptColumn, itemIds: offer.itemIds, entries: offer.entries,
      text: offer.text, deadline: offer.deadline, offer
    };
    this._state = state;
    const economy = getEconomy(actor);
    const inCombat = !!economy;
    const myTurn = isActorsTurn(actor);
    // Outside its own turn, in combat, the bar rests: portrait, HP and the columns marked "resting"
    const resting = inCombat && !myTurn;
    if ( inCombat ) this._fullBar = false;
    const canExplore = !inCombat && this.#hasExploration(actor);
    this._exploring = canExplore && !this._fullBar;
    const columns = this.adapter.getEntries(actor, state);
    this._columns = columns;

    this.#applyAppearance();
    this.element.classList.toggle("incapacitated", !!state.incapacitated);
    this.element.classList.toggle("resting", resting);
    this.element.classList.toggle("exploring", this._exploring);

    const parts = this.#layout(actor, { resting, economy, columns });
    if ( canExplore ) parts.push(this.#renderContextButton());
    const macros = macroMode();
    if ( !resting && (macros === "button") ) parts.push(this.#renderMacroButton());
    if ( myTurn && this.#canEndTurn(actor) ) parts.push(this.#renderEndTurn());
    this._creatures = getCreatures(this.adapter);
    this.element.innerHTML = [
      `<div class="qhud-main">`,
      `<div class="qhud-grip" data-action="drag"><i class="fa-solid fa-grip-vertical"></i></div>`,
      this.#renderPortrait(actor),
      `<div class="qhud-sep"></div>`,
      ...parts,
      `</div>`,
      (macros === "inside") ? renderMacroRow() : "",
      this.#renderWaits(state.waits),
      this.#renderPrompt(state.prompt)
    ].join("");
    this.element.hidden = false;
    syncHotbar(true);
    this.#position();
    this.#runCountdown(state.prompt);
    if ( this.flyout.isOpen ) this.flyout.refresh(this.element);
    dropOrphanTooltip();
    this.adapter.afterRender?.(actor);
    releaseHiddenOffers();
  }

  /**
   * "Reactions in the bar": what triggered the reaction, the seconds left and a "No reaction" button,
   * on a strip above the bar. Without the setting the automation's own window does this.
   * @param {object} [prompt]
   */
  #renderPrompt(prompt) {
    if ( !prompt || !getSetting("reactionsInBar") ) return "";
    const time = prompt.deadline ? `<span class="qhud-prompt-time"></span>` : "";
    return `<div class="qhud-prompt" role="alert">
      <i class="fa-solid fa-bolt"></i>
      <span class="qhud-prompt-text">${esc(prompt.text || t("QHUD.Prompt.Title"))}</span>
      ${time}
      <button type="button" class="qhud-prompt-decline" data-action="prompt-decline">${t("QHUD.Prompt.Decline")}</button>
    </div>`;
  }

  /** Update the seconds left on the prompt strip every half second, without redrawing the bar. */
  #runCountdown(prompt) {
    clearInterval(this._countdown);
    const el = this.element.querySelector(".qhud-prompt-time");
    if ( !el || !prompt?.deadline ) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((prompt.deadline - Date.now()) / 1000));
      el.textContent = `${left}s`;
      el.classList.toggle("urgent", left <= 3);
      if ( !left ) clearInterval(this._countdown);
    };
    tick();
    this._countdown = setInterval(tick, 500);
  }

  /** Does this actor get the exploration bar out of combat? */
  #hasExploration(actor) {
    if ( !getSetting("exploration") || !this.adapter.explorationLayout ) return false;
    return this.adapter.canExplore?.(actor) ?? true;
  }

  /** What stands on the bar now. An offered reaction brings its column to the exploration bar. */
  #currentLayout() {
    if ( !this._exploring ) return this.adapter.layout ?? [];
    const column = this._state.prompt?.column;
    return column ? [...this.adapter.explorationLayout, "|", `col:${column}`] : this.adapter.explorationLayout;
  }

  /**
   * The adapter's layout, as HTML parts: "col:<id>" a column, "btn:<id>" a button, "|" a separator.
   * Separators are dropped where nothing stands on one side.
   */
  #layout(actor, { resting, economy, columns }) {
    const parts = [];
    for ( const item of this.#currentLayout() ) {
      if ( item === "|" ) {
        if ( parts.length && (parts.at(-1) !== "|") ) parts.push("|");
        continue;
      }
      const [kind, id] = item.split(":");
      if ( kind === "col" ) {
        const def = this.adapter.columns.find(c => c.id === id);
        if ( !def || (resting && !def.resting) ) continue;
        const html = this.#renderColumn(def, columns[id] ?? [], economy);
        if ( html ) parts.push(html);
      } else if ( (kind === "btn") && !resting ) {
        const def = this.adapter.buttons?.find(b => b.id === id);
        if ( !def || (def.visible && !def.visible(actor)) ) continue;
        parts.push(this.#renderButton(def, actor));
      }
    }
    // The exploration bar goes on with the core's own buttons, so it may end with a separator
    while ( !this._exploring && (parts.at(-1) === "|") ) parts.pop();
    return parts.map(p => (p === "|") ? `<div class="qhud-sep"></div>` : p);
  }

  /** Theme, accent and background opacity from the Appearance settings. The size is applied by #position. */
  #applyAppearance() {
    const look = getAppearance();
    const light = isLightTheme(look);
    const accent = accentColor(look);
    for ( const el of [this.element, this.flyout.element] ) {
      el.classList.toggle("theme-light", light);
      el.classList.toggle("theme-dark", !light);
      el.style.setProperty("--qhud-accent", accent);
      el.style.setProperty("--qhud-opacity", `${look.opacity}%`);
    }
  }

  /** Classes the adapter adds to a slot or row (out of range...), plus the reaction prompt. */
  #slotClass(entry) {
    const classes = [this._state.slotClass?.(entry) ?? ""];
    if ( entry?.itemId && this._state.prompt?.itemIds?.has(entry.itemId) ) classes.push("prompted");
    return classes.join(" ").trim();
  }

  /** Tooltip attributes for an entry: the adapter's rich tooltip, or the plain name. */
  #tooltip(entry, direction="UP") {
    return this.adapter.tooltip?.(entry, direction, this.helpers) ?? `data-tooltip="${esc(entry.name)}"`;
  }

  /** The automation is waiting for other players' rolls: a badge on the bar's top edge. */
  #renderWaits(waits) {
    if ( !waits?.length ) return "";
    const names = waits.map(w => w.name).filter(Boolean).join(", ");
    const tip = esc(`${t("QHUD.Waiting")}${names ? `: ${names}` : ""}`);
    return `<div class="qhud-wait" data-tooltip="${tip}"><i class="fa-solid fa-hourglass-half"></i>${
      esc(game.i18n.format("QHUD.WaitingCount", { count: waits.length }))}</div>`;
  }

  #renderPortrait(actor) {
    const v = this.adapter.getVitals(actor, { exploring: this._exploring });
    const action = a => a ? ` data-action="${a}"` : "";
    const badge = v.badge ? `<span class="qhud-badge ${v.badge.action ? "clickable" : ""}"${action(v.badge.action)}
      data-tooltip="${esc(v.badge.tooltip ?? "")}">${esc(v.badge.text)}</span>` : "";
    const hp = v.hp;
    const temp = hp?.temp ? ` +${hp.temp}` : "";
    const stats = (v.stats ?? []).map(s => `<span class="${s.action ? "clickable" : ""}"${action(s.action)}${s.tooltip ? ` data-tooltip="${esc(s.tooltip)}"` : ""}>${
      s.icon ? `<i class="${s.icon}"></i>` : ""}${esc(s.text)}</span>`).join("");
    const hpBar = hp ? `
        <div class="qhud-hp">
          <div class="qhud-hp-fill" style="width:${hp.pct}%"></div>
          <div class="qhud-hp-temp" style="width:${hp.tempPct ?? 0}%"></div>
          <span>${hp.value} / ${hp.max}${temp}</span>
        </div>` : "";
    // Several creatures to play: a button for the picker, and a number when names repeat
    const creatures = this._creatures ?? [];
    const token = this.#token;
    const same = creatures.find(c => c.token === token);
    const number = same && (same.name !== token.name) ? same.name.slice(token.name.length) : "";
    const picker = creatures.length > 1 ? `<button type="button" class="qhud-pick" data-flyout="creatures"
      aria-label="${t("QHUD.Creatures")}"><i class="fa-solid fa-users"></i></button>` : "";
    return `
      <div class="qhud-portrait" data-action="sheet" data-tooltip="${esc(v.name + number)}">
        <img src="${esc(v.img)}" alt="">${badge}${picker}
      </div>
      <div class="qhud-vitals">
        <div class="qhud-name">${esc(v.name)}${number ? `<small>${esc(number)}</small>` : ""}</div>${hpBar}
        <div class="qhud-stats">${stats}</div>
      </div>`;
  }

  #renderLabel(def, economy) {
    const label = t(def.label);
    const counter = def.counter?.(this.actor);
    if ( counter?.max ) {
      // Click spends one, Shift+click restores one
      const pips = Array.from({ length: counter.max }, (_, i) => `<i class="${i < counter.value ? "full" : ""}"></i>`).join("");
      return `<div class="qhud-label">${label}<span class="qhud-counter" data-action="counter" data-col="${def.id}"
        data-tooltip="QHUD.CounterHint">${pips}</span></div>`;
    }
    if ( !economy || !def.economy ) return `<div class="qhud-label">${label}</div>`;
    const spent = !economy[def.id];
    return `<div class="qhud-label ${spent ? "spent" : ""}">
      <span class="qhud-pip" data-action="economy" data-type="${def.id}" data-tooltip="QHUD.EconomyToggle"></span>${label}
    </div>`;
  }

  #renderSlot(entry, { spent=false }={}) {
    const single = entry.quantity && (entry.uses?.max === 1);
    const badge = (entry.uses && !single) ? `<span class="qhud-uses">${entry.uses.value}/${entry.uses.max}</span>`
      : entry.quantity ? `<span class="qhud-uses">${entry.quantity}</span>` : "";
    const level = entry.level ? `<span class="qhud-level">${entry.level}</span>` : "";
    const empty = (entry.uses && (entry.uses.value <= 0)) || entry.unavailable;
    return `<button type="button" class="qhud-slot ${spent || empty ? "dim" : ""} ${this.#slotClass(entry)}" data-action="use"
        data-item-id="${entry.itemId}" data-activity-id="${entry.activityId ?? ""}" ${this.#tooltip(entry, "UP")}
        aria-label="${esc(entry.name)}">
        <img src="${esc(entry.img)}" alt="">${level}${badge}
      </button>`;
  }

  #renderColumn(def, entries, economy) {
    const spent = (economy && def.economy) ? !economy[def.id] : false;
    // A column with nothing in it is only worth showing for its economy tracker
    if ( !entries.length && !(economy && def.economy) ) return "";
    // While reactions are offered, all of them fit on the bar
    const isPrompted = this._state.prompt?.column === def.id;
    const max = Math.max(def.visible ?? DEFAULT_VISIBLE, isPrompted ? this._state.prompt.entries?.length ?? 0 : 0);
    const shown = entries.length > max ? entries.slice(0, isPrompted ? max : max - 1) : entries;
    const extra = entries.length - shown.length;
    const more = extra > 0 ? `<button type="button" class="qhud-slot qhud-more" data-flyout="more-${def.id}"
        aria-label="${t("QHUD.More")}">+${extra}</button>` : "";
    this._shown[def.id] = shown.length;
    const prompted = isPrompted ? "prompted" : "";
    return `<div class="qhud-col ${entries.length ? "" : "empty"} ${prompted}" data-col="${def.id}">
      ${this.#renderLabel(def, economy)}
      <div class="qhud-slots">${shown.map(e => this.#renderSlot(e, { spent })).join("")}${more}</div>
    </div>`;
  }

  /** A button that opens one of the adapter's flyouts. */
  #renderButton(def, actor) {
    const label = t(def.label);
    const button = def.render?.(actor, this.helpers)
      ?? `<button type="button" class="qhud-slot qhud-icon" data-flyout="${def.id}" aria-label="${label}">
        <i class="${def.icon}"></i></button>`;
    return `<div class="qhud-col ${def.keepWhenIncapacitated ? "qhud-keep" : ""}" data-col="${def.id}">
      <div class="qhud-label">${label}</div>
      <div class="qhud-slots">${button}</div>
    </div>`;
  }

  /** Out of combat: switch between the exploration bar and the full one. */
  #renderContextButton() {
    const key = this._exploring ? "Combat" : "Explore";
    return `<div class="qhud-col" data-col="context">
      <div class="qhud-label">${t(`QHUD.Context.${key}`)}</div>
      <div class="qhud-slots"><button type="button" class="qhud-slot qhud-icon" data-action="context"
        data-tooltip="QHUD.Context.${key}Hint" aria-label="${t(`QHUD.Context.${key}`)}"><i class="fa-solid ${
        this._exploring ? "fa-swords" : "fa-compass"}"></i></button></div>
    </div>`;
  }

  #renderMacroButton() {
    return `<div class="qhud-col qhud-keep" data-col="macros">
      <div class="qhud-label">${t("QHUD.Macros")}</div>
      <div class="qhud-slots"><button type="button" class="qhud-slot qhud-icon" data-flyout="macros"
        aria-label="${t("QHUD.Macros")}"><i class="fa-solid fa-code"></i></button></div>
    </div>`;
  }

  #renderEndTurn() {
    return `<button type="button" class="qhud-end" data-action="end-turn" data-tooltip="QHUD.EndTurn"
      aria-label="${t("QHUD.EndTurn")}"><i class="fa-solid fa-hourglass-end"></i></button>`;
  }

  #canEndTurn(actor) {
    const c = getCombatant(actor);
    return !!c && (game.user.isGM || c.isOwner);
  }

  /* -------------------------------------------- */
  /*  Flyouts                                     */
  /* -------------------------------------------- */

  #buildFlyout(id) {
    const actor = this.actor;
    if ( !actor ) return null;
    if ( id === "macros" ) return buildMacroFlyout();
    if ( id === "creatures" ) return (this._creatures?.length > 1) ? buildCreatureFlyout(this._creatures, this.adapter, actor) : null;
    if ( id?.startsWith("more-") ) return this.#buildMore(id.slice(5));
    const def = this.adapter.buttons?.find(b => b.id === id);
    return def?.flyout?.(actor, this.helpers) ?? null;
  }

  /** The entries of a column that did not fit on the bar. */
  #buildMore(type) {
    const def = this.adapter.columns.find(c => c.id === type);
    const entries = this._columns?.[type] ?? [];
    const rest = entries.slice(this._shown[type] ?? 0);
    if ( !def || !rest.length ) return null;
    const rows = rest.map(e => `<div class="qhud-row ${this.#slotClass(e)}">
      <button type="button" class="qhud-row-main" data-action="use" data-item-id="${e.itemId}"
        data-activity-id="${e.activityId ?? ""}" ${this.#tooltip(e, "LEFT")}>
        <img src="${esc(e.img)}" alt=""><span class="qhud-row-name">${esc(e.name)}</span>
        ${e.uses ? `<span class="qhud-count">${e.uses.value}/${e.uses.max}</span>` : ""}
      </button></div>`).join("");
    return `${flyoutHeader(t(def.label))}<div class="qhud-list qhud-scroll">${rows}</div>`;
  }

  /* -------------------------------------------- */
  /*  Events                                      */
  /* -------------------------------------------- */

  #activateListeners() {
    const el = this.element;
    el.addEventListener("click", ev => this.#onClick(ev));
    el.addEventListener("contextmenu", ev => this.#onContext(ev));
    el.addEventListener("pointerover", ev => {
      const trigger = ev.target.closest("[data-flyout]");
      if ( trigger ) this.flyout.hover(trigger);
    });
    el.addEventListener("pointerout", ev => {
      const trigger = ev.target.closest("[data-flyout]");
      if ( trigger && !trigger.contains(ev.relatedTarget) && !this.flyout.isOpen ) this.flyout.cancelHover();
    });
    // Resting on the portrait or on a creature in the picker outlines its token on the map
    const outline = (ev, on) => {
      const row = ev.target.closest(".qhud-creature");
      const token = row ? canvas.scene?.tokens.get(row.dataset.token) : ev.target.closest(".qhud-portrait") ? this.#token : null;
      if ( token && !(row ?? ev.target.closest(".qhud-portrait")).contains(ev.relatedTarget) ) highlightToken(token, on, ev);
    };
    for ( const root of [el, this.flyout.element] ) {
      root.addEventListener("pointerover", ev => outline(ev, true));
      root.addEventListener("pointerout", ev => outline(ev, false));
    }
    el.addEventListener("mousedown", ev => { if ( ev.button === 1 ) ev.preventDefault(); });
    el.addEventListener("auxclick", ev => {
      if ( ev.button !== 1 ) return;
      const trigger = ev.target.closest("[data-flyout]");
      if ( !trigger ) return;
      ev.preventDefault();
      if ( this.flyout.state?.trigger === trigger ) this.flyout.togglePin();
      else this.flyout.open(trigger, { pinned: true });
    });
    el.addEventListener("pointerdown", ev => {
      if ( ev.button !== 0 ) return;
      if ( ev.target.closest("[data-action='drag']") ) this.#startDrag(ev);
    });
  }

  async #onClick(event) {
    const actor = this.actor;
    if ( !actor ) return;
    const macro = event.target.closest("[data-hotbar]");
    if ( macro ) {
      game.tooltip.deactivate();
      clickHotbar(macro.dataset.hotbar);
      // Mute and lock change the hotbar without redrawing it
      return this.render();
    }
    const trigger = event.target.closest("[data-flyout]");
    if ( trigger ) {
      event.preventDefault();
      // A click opens the flyout locked, a second one closes it. Shift+click pins it, like a middle click
      const open = this.flyout.state?.trigger === trigger;
      if ( event.shiftKey ) this.flyout.open(trigger, { pinned: true });
      else if ( open && this.flyout.state.locked ) this.flyout.close();
      else this.flyout.openLocked(trigger);
      return;
    }
    const target = event.target.closest("[data-action]");
    if ( !target ) return;
    switch ( target.dataset.action ) {
      case "sheet": return actor.sheet?.render(true);
      case "context":
        this._fullBar = !this._fullBar;
        return this.render();
      case "economy": return toggleSpent(actor, target.dataset.type);
      case "end-turn": return game.combat?.nextTurn();
      case "use": return this.#use(event, target);
      case "prompt-decline": {
        const offer = this._state.prompt?.offer;
        return offer ? offer.settle({ status: "declined" }) : this.adapter.declinePrompt?.(actor);
      }
      default: return this.adapter.onAction?.(target.dataset.action, { ...target.dataset }, event, actor);
    }
  }

  #onContext(event) {
    const slot = event.target.closest("[data-action='use']");
    if ( !slot || !this.actor ) return;
    event.preventDefault();
    if ( this.adapter.openSheet ) return this.adapter.openSheet(this.actor, { ...slot.dataset });
    this.actor.items.get(slot.dataset.itemId)?.sheet?.render(true);
  }

  async #onFlyoutClick(event) {
    const target = event.target.closest("[data-action]");
    const actor = this.actor;
    if ( !target || !actor ) return;
    event.preventDefault();
    // Changing macro page keeps the flyout open
    if ( target.dataset.action === "macro-page" ) {
      await ui.hotbar?.cyclePage(Number(target.dataset.direction));
      return this.flyout.refresh(this.element);
    }
    this.flyout.used();
    switch ( target.dataset.action ) {
      case "macro":
        return clickHotbar(target.dataset.hotbar);
      case "pick":
        return this.#pick(target.dataset.token);
      case "use":
        return this.#use(event, target);
      default:
        return this.adapter.onAction?.(target.dataset.action, { ...target.dataset }, event, actor);
    }
  }

  async #use(event, target) {
    game.tooltip?.deactivate?.();
    const data = { ...target.dataset };
    // An offered reaction: answer the offer instead of starting a second use
    const prompt = this._state.prompt;
    if ( prompt?.itemIds?.has(data.itemId) ) {
      if ( prompt.offer ) return chooseOffer(prompt.offer, data.itemId, data.activityId);
      if ( this.adapter.answerPrompt?.(this.actor, data.itemId) ) return;
    }
    await this.adapter.use(this.actor, data, event);
  }

  /* -------------------------------------------- */
  /*  Position                                    */
  /* -------------------------------------------- */

  #position() {
    const el = this.element;
    if ( el.hidden ) return;
    placeCorners();
    const mode = getSetting("position");
    const scale = getAppearance().scale / 100;
    const size = { width: el.offsetWidth * scale, height: el.offsetHeight * scale };
    const { left, top } = game.settings.get(MODULE_ID, "freePosition") ?? {};
    const free = (mode === "free") && Number.isFinite(left) && Number.isFinite(top);
    const place = free ? { left, top, fit: Math.min(1, (window.innerWidth - 16) / size.width) } : placeBar(mode, size);
    this._scale = scale * place.fit;
    if ( free ) {
      place.left = Math.max(0, Math.min(left, window.innerWidth - (size.width * place.fit)));
      place.top = Math.max(0, Math.min(top, window.innerHeight - (size.height * place.fit)));
    }
    const fromTop = place.top !== undefined;
    el.style.transformOrigin = fromTop ? "0 0" : "0 100%";
    el.style.transform = `scale(${this._scale})`;
    el.style.left = `${Math.round(place.left)}px`;
    el.style.top = fromTop ? `${Math.round(place.top)}px` : "";
    el.style.bottom = fromTop ? "" : `${Math.round(place.bottom)}px`;
  }

  #startDrag(event) {
    event.preventDefault();
    const el = this.element;
    const r = el.getBoundingClientRect();
    const dx = event.clientX - r.left;
    const dy = event.clientY - r.top;
    el.classList.add("dragging");
    const move = ev => {
      el.style.transformOrigin = "0 0";
      el.style.transform = `scale(${this._scale})`;
      el.style.bottom = "";
      el.style.left = `${ev.clientX - dx}px`;
      el.style.top = `${ev.clientY - dy}px`;
    };
    const up = async ev => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.classList.remove("dragging");
      // A click on the grip without moving keeps the current position mode
      if ( Math.hypot(ev.clientX - event.clientX, ev.clientY - event.clientY) < 4 ) return this.#position();
      const left = Math.round(ev.clientX - dx);
      const top = Math.round(ev.clientY - dy);
      await game.settings.set(MODULE_ID, "freePosition", { left, top });
      if ( getSetting("position") !== "free" ) await game.settings.set(MODULE_ID, "position", "free");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
}
