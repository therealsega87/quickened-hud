import { MODULE_ID, getSetting } from "./settings.mjs";
import { getCombatant, getEconomy, isActorsTurn, toggleSpent } from "./economy.mjs";
import { Flyout } from "./flyout.mjs";
import { accentColor, getAppearance, isLightTheme, placeCorners } from "./appearance.mjs";
import { chooseOffer, currentOffer, findOffered, releaseHiddenOffers } from "./offers.mjs";
import {
  countParts, dropOrphanTooltip, esc, flyoutHeader, isEmpty, isPlacing, keyHints, reportError, rowCount, t
} from "./helpers.mjs";
import { activateMacros, buildMacroFlyout, clickHotbar, macroMode, renderMacroRow, syncHotbar } from "./macros.mjs";
import { buildCreatureFlyout, getCreatures, highlightToken } from "./creatures.mjs";
import { placeBar } from "./placement.mjs";

/** Slots a column shows before the rest go to a "+N" menu, when the adapter does not say. */
const DEFAULT_VISIBLE = 2;

/** A second click on End turn this soon is a double click, not another creature's turn ending. */
const END_TURN_MS = 700;

/** A redraw waits for the mouse button to come up, or the click would be lost. This long at most. */
const MAX_PRESS_MS = 3000;

/**
 * One floating element above the canvas, never inside Foundry's interface layout.
 * It knows nothing about any game system: see ADAPTERS.md.
 */
export class QuickenedHud {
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
    /** The creature chosen in the picker during combat, until the turn changes. */
    this._picked = null;
    /** Uuid of the last creature the GM's bar showed in combat. */
    this._lastCreature = null;
    /** Out of combat, show the full bar instead of the exploration one? Until the next combat. */
    this._fullBar = false;
    this._exploring = false;
    /** What the last render drew: entries and visible slots of each column, creatures, the adapter's state. */
    this._columns = {};
    this._shown = {};
    this._creatures = [];
    this._state = {};
    this._scale = 1;
    this._countdown = null;
    this._pressedAt = null;
    this._endedTurnAt = -Infinity;

    this.flyout = new Flyout({
      build: id => this.#buildFlyout(id),
      onClick: this.#guard("Menu click", ev => this.#onFlyoutClick(ev))
    });
    this.flyout.element.dataset.system = adapter.id;

    const roots = [this.element, this.flyout.element];
    activateMacros(roots);
    // The scene list or sidebar may have opened since the last redraw
    for ( const root of roots ) root.addEventListener("pointerenter", placeCorners);

    this.render = foundry.utils.debounce(() => this.#render(), 50);
    this.#activateListeners(roots);
    window.addEventListener("resize", foundry.utils.debounce(() => this.#position(), 100));
  }

  /** Is the bar on screen and showing this actor? */
  isShowing(actor) {
    return !!actor && !!this.actor && !this.element.hidden && !isPlacing() && (this.actor.uuid === actor.uuid);
  }

  /** Is this actor on the bar or in the creature list? */
  concerns(actor) {
    if ( !actor ) return false;
    // By id: a base actor's change reaches its unlinked tokens too
    return (actor.id === this.actor?.id) || this._creatures.some(c => c.actor?.id === actor.id);
  }

  /** Handed to the adapter when it builds HTML for the bar or a menu. */
  get helpers() {
    return {
      esc, t, keyHints, rowCount, isEmpty,
      header: flyoutHeader,
      state: this._state,
      exploring: this._exploring,
      tooltip: (entry, direction) => this.#tooltip(entry, direction),
      slotClass: entry => this.#slotClass(entry)
    };
  }

  #guard(where, fn) {
    return async event => {
      try { await fn(event); }
      catch ( err ) { reportError(where, err); }
    };
  }

  /* Which actor */

  #resolveActor() {
    if ( getSetting("hidden") ) return null;
    const selected = canvas.tokens?.controlled.at(-1)?.actor ?? null;
    if ( selected || (this._picked?.turn !== this.#turnKey()) ) this._picked = null;
    const actor = selected ?? this._picked?.actor ?? (game.user.isGM ? this.#followTurn() : this.#ownCharacter());
    if ( game.user.isGM && game.combat?.started && actor && !actor.hasPlayerOwner ) this._lastCreature = actor.uuid;
    if ( !actor?.isOwner || !this.adapter.isSupportedActor(actor) ) return null;
    if ( (getSetting("show") === "combat") && !getCombatant(actor) ) return null;
    return actor;
  }

  #ownCharacter() {
    const character = game.user.character;
    return character ? (this.adapter.currentForm?.(character) ?? character) : null;
  }

  /** While a player acts, the GM's last creature stays, with its reactions and legendary actions. */
  #followTurn() {
    if ( !game.combat?.started ) return null;
    const current = game.combat.combatant?.actor;
    if ( current && !current.hasPlayerOwner ) return current;
    const creatures = getCreatures(this.adapter).filter(c => !c.combatant?.isDefeated);
    return (creatures.find(c => c.actor.uuid === this._lastCreature) ?? creatures[0])?.actor ?? null;
  }

  #turnKey() {
    const c = game.combat;
    return c?.started ? `${c.id}.${c.round}.${c.turn}` : null;
  }

  /** The token of the creature on the bar. A linked actor can have several: the selected one first. */
  get #token() {
    if ( !this.actor ) return null;
    const selected = canvas.tokens?.controlled.find(token => token.actor === this.actor);
    return selected?.document ?? this.actor.token ?? this.actor.getActiveTokens(false, true)[0] ?? null;
  }

  #pick(tokenId, event) {
    const creature = this._creatures.find(c => c.token.id === tokenId);
    if ( !creature?.actor ) return;
    const { token, actor } = creature;
    highlightToken(token, false, event);
    const turn = this.#turnKey();
    // In combat nothing is selected, so the bar goes back to following the turn by itself
    if ( turn ) {
      this._picked = { actor, turn };
      canvas.tokens?.releaseAll();
    }
    else token.object?.control({ releaseOthers: true });
    if ( token.object ) canvas.animatePan({ ...token.object.center, duration: 250 });
    this.render();
  }

  /* Rendering */

  #render() {
    if ( this._pressedAt && (Date.now() - this._pressedAt < MAX_PRESS_MS) ) return this.render();
    try {
      this.actor = this.#resolveActor();
      if ( this.actor ) this.#draw(this.actor);
      else this.#hide();
    } catch ( err ) {
      reportError("Could not draw the bar", err);
      this.actor = null;
      this.#hide();
    }
  }

  #hide() {
    this.element.hidden = true;
    syncHotbar(false);
    this.flyout.close();
    clearInterval(this._countdown);
    // Every reaction window the adapter hid must come back
    this.adapter.afterRender?.(null);
    releaseHiddenOffers();
  }

  #readState(actor) {
    const state = this.adapter.getState?.(actor) ?? {};
    // The automation's own prompt comes first: its window has a countdown running
    const offer = state.prompt ? null : currentOffer(actor);
    if ( offer ) state.prompt = {
      column: this.adapter.promptColumn, entries: offer.entries, text: offer.text, deadline: offer.deadline, offer
    };
    return state;
  }

  #draw(actor) {
    const state = this._state = this.#readState(actor);
    const economy = getEconomy(actor);
    const inCombat = !!economy;
    const myTurn = isActorsTurn(actor);
    const resting = inCombat && !myTurn;
    if ( inCombat ) this._fullBar = false;
    const canExplore = !inCombat && this.#hasExploration(actor);
    this._exploring = canExplore && !this._fullBar;
    this._columns = this.adapter.getEntries(actor, state);
    this._creatures = getCreatures(this.adapter);

    this.#applyAppearance();
    this.element.classList.toggle("incapacitated", !!state.incapacitated);
    this.element.classList.toggle("resting", resting);
    this.element.classList.toggle("exploring", this._exploring);

    const macros = macroMode();
    const parts = this.#layout(actor, { resting, economy });
    if ( canExplore ) parts.push(this.#renderContextButton());
    if ( macros === "button" ) parts.push(this.#renderMacroButton());
    if ( myTurn ) parts.push(this.#renderEndTurn());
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

  #renderPrompt(prompt) {
    if ( !prompt || !getSetting("reactionsInBar") ) return "";
    const hasTime = prompt.deadline || prompt.secondsLeft;
    return `<div class="qhud-prompt" role="alert">
      <i class="fa-solid fa-bolt"></i>
      <span class="qhud-prompt-text">${esc(prompt.text || t("QHUD.Prompt.Title"))}</span>
      ${hasTime ? `<span class="qhud-prompt-time"></span>` : ""}
      <button type="button" class="qhud-prompt-decline" data-action="prompt-decline">${t("QHUD.Prompt.Decline")}</button>
    </div>`;
  }

  #runCountdown(prompt) {
    clearInterval(this._countdown);
    const el = this.element.querySelector(".qhud-prompt-time");
    if ( !el ) return;
    const tick = () => {
      const left = Math.max(0, prompt.secondsLeft?.() ?? Math.ceil((prompt.deadline - Date.now()) / 1000));
      el.textContent = `${left}s`;
      el.classList.toggle("urgent", left <= 3);
      if ( !left ) clearInterval(this._countdown);
    };
    tick();
    this._countdown = setInterval(tick, 500);
  }

  #hasExploration(actor) {
    if ( !getSetting("exploration") || !this.adapter.explorationLayout ) return false;
    return this.adapter.canExplore?.(actor) ?? true;
  }

  #currentLayout() {
    if ( !this._exploring ) return this.adapter.layout;
    const column = this._state.prompt?.column;
    return column ? [...this.adapter.explorationLayout, "|", `col:${column}`] : this.adapter.explorationLayout;
  }

  #layout(actor, { resting, economy }) {
    const parts = [];
    for ( const item of this.#currentLayout() ) {
      if ( item === "|" ) {
        if ( parts.length && (parts.at(-1) !== "|") ) parts.push("|");
        continue;
      }
      const [kind, id] = item.split(":");
      const def = (kind === "col" ? this.adapter.columns : this.adapter.buttons ?? []).find(d => d.id === id);
      if ( !def || (resting && !def.resting) ) continue;
      const html = (kind === "col") ? this.#renderColumn(def, this._columns[id] ?? [], economy)
        : (def.visible?.(actor) ?? true) ? this.#renderButton(def, actor) : "";
      if ( html ) parts.push(html);
    }
    // The exploration bar goes on with the core's own buttons, so it may end with a separator
    while ( !this._exploring && (parts.at(-1) === "|") ) parts.pop();
    return parts.map(p => (p === "|") ? `<div class="qhud-sep"></div>` : p);
  }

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

  #slotClass(entry) {
    const offered = this._state.prompt?.entries.length && findOffered(this._state.prompt.entries, entry);
    return [this._state.slotClass?.(entry), offered && "prompted"].filter(Boolean).join(" ");
  }

  #tooltip(entry, direction="UP") {
    return this.adapter.tooltip?.(entry, direction, this.helpers) ?? `data-tooltip-text="${esc(entry.name)}"`;
  }

  #renderWaits(waits) {
    if ( !waits?.length ) return "";
    const names = waits.map(w => w.name).filter(Boolean).join(", ");
    const tip = names ? `${t("QHUD.Waiting")}: ${names}` : t("QHUD.Waiting");
    return `<div class="qhud-wait" data-tooltip-text="${esc(tip)}"><i class="fa-solid fa-hourglass-half"></i>${
      esc(game.i18n.format("QHUD.WaitingCount", { count: waits.length }))}</div>`;
  }

  #renderPortrait(actor) {
    const v = this.adapter.getVitals(actor, { exploring: this._exploring });
    const number = this._creatures.find(c => c.token === this.#token)?.number;
    const suffix = number ? ` #${number}` : "";
    const picker = this._creatures.length > 1 ? `<button type="button" class="qhud-pick" data-flyout="creatures"
      aria-label="${t("QHUD.Creatures")}"><i class="fa-solid fa-users"></i></button>` : "";
    return `
      <div class="qhud-portrait" data-action="sheet" data-tooltip-text="${esc(v.name + suffix)}">
        <img src="${esc(v.img)}" alt="">${v.badge ? this.#renderStat(v.badge, "qhud-badge") : ""}${picker}
      </div>
      <div class="qhud-vitals">
        <div class="qhud-name">${esc(v.name)}${suffix ? `<small>${suffix}</small>` : ""}</div>${this.#renderHp(v.hp)}
        <div class="qhud-stats">${(v.stats ?? []).map(s => this.#renderStat(s)).join("")}</div>
      </div>`;
  }

  #renderStat({ icon, text, tooltip, action }, cls="") {
    const attributes = [
      `class="${cls} ${action ? "clickable" : ""}"`,
      action ? `data-action="${action}"` : "",
      tooltip ? `data-tooltip-text="${esc(t(tooltip))}"` : ""
    ].join(" ");
    return `<span ${attributes}>${icon ? `<i class="${icon}"></i>` : ""}${esc(text)}</span>`;
  }

  #renderHp(hp) {
    if ( !hp ) return "";
    return `
        <div class="qhud-hp">
          <div class="qhud-hp-fill" style="width:${hp.pct}%"></div>
          <div class="qhud-hp-temp" style="width:${hp.tempPct ?? 0}%"></div>
          <span>${hp.value} / ${hp.max}${hp.temp ? ` +${hp.temp}` : ""}</span>
        </div>`;
  }

  #renderLabel(def, economy) {
    const label = t(def.label);
    const counter = def.counter?.(this.actor);
    if ( counter?.max ) {
      const pips = Array.from({ length: counter.max }, (_, i) => `<i class="${i < counter.value ? "full" : ""}"></i>`).join("");
      return `<div class="qhud-label">${label}<span class="qhud-counter" data-action="counter" data-col="${def.id}"
        data-tooltip="QHUD.CounterHint">${pips}</span></div>`;
    }
    if ( !economy || !def.economy ) return `<div class="qhud-label">${label}</div>`;
    return `<div class="qhud-label ${economy[def.id] ? "" : "spent"}">
      <span class="qhud-pip" data-action="economy" data-type="${def.id}" data-tooltip="QHUD.EconomyToggle"></span>${label}
    </div>`;
  }

  #renderSlot(entry, { spent }) {
    const { uses, quantity } = countParts(entry);
    const badge = uses || quantity;
    const classes = `qhud-slot ${spent || isEmpty(entry) ? "dim" : ""} ${this.#slotClass(entry)}`;
    return `<button type="button" class="${classes}" data-action="use"
        data-item-id="${entry.itemId}" data-activity-id="${entry.activityId ?? ""}" ${this.#tooltip(entry, "UP")}
        aria-label="${esc(entry.name)}">
        <img src="${esc(entry.img)}" alt="">${entry.level ? `<span class="qhud-level">${entry.level}</span>` : ""}${
        badge ? `<span class="qhud-uses">${badge}</span>` : ""}
      </button>`;
  }

  #renderColumn(def, entries, economy) {
    const isTracked = economy && def.economy;
    if ( !entries.length && !isTracked ) return "";
    // While reactions are offered, all of them fit on the bar
    const offered = (this._state.prompt?.column === def.id) ? this._state.prompt.entries.length : 0;
    const max = Math.max(def.visible ?? DEFAULT_VISIBLE, offered);
    const shown = entries.length > max ? entries.slice(0, offered ? max : max - 1) : entries;
    this._shown[def.id] = shown.length;
    const extra = entries.length - shown.length;
    const more = extra ? `<button type="button" class="qhud-slot qhud-more" data-flyout="more-${def.id}"
        aria-label="${t("QHUD.More")}">+${extra}</button>` : "";
    const spent = isTracked && !economy[def.id];
    return `<div class="qhud-col ${entries.length ? "" : "empty"} ${offered ? "prompted" : ""}" data-col="${def.id}">
      ${this.#renderLabel(def, economy)}
      <div class="qhud-slots">${shown.map(e => this.#renderSlot(e, { spent })).join("")}${more}</div>
    </div>`;
  }

  #buttonColumn(id, label, button, { keep=false }={}) {
    return `<div class="qhud-col ${keep ? "qhud-keep" : ""}" data-col="${id}">
      <div class="qhud-label">${label}</div>
      <div class="qhud-slots">${button}</div>
    </div>`;
  }

  #renderButton(def, actor) {
    const label = t(def.label);
    const button = def.render?.(actor, this.helpers)
      ?? `<button type="button" class="qhud-slot qhud-icon" data-flyout="${def.id}" aria-label="${label}">
        <i class="${def.icon}"></i></button>`;
    return this.#buttonColumn(def.id, label, button, { keep: def.keepWhenIncapacitated });
  }

  #renderContextButton() {
    const key = this._exploring ? "Combat" : "Explore";
    const label = t(`QHUD.Context.${key}`);
    return this.#buttonColumn("context", label, `<button type="button" class="qhud-slot qhud-icon" data-action="context"
      data-tooltip="QHUD.Context.${key}Hint" aria-label="${label}"><i class="fa-solid ${
      this._exploring ? "fa-swords" : "fa-compass"}"></i></button>`);
  }

  #renderMacroButton() {
    const label = t("QHUD.Macros");
    return this.#buttonColumn("macros", label, `<button type="button" class="qhud-slot qhud-icon" data-flyout="macros"
      aria-label="${label}"><i class="fa-solid fa-code"></i></button>`, { keep: true });
  }

  #renderEndTurn() {
    return `<button type="button" class="qhud-end" data-action="end-turn" data-tooltip="QHUD.EndTurn"
      aria-label="${t("QHUD.EndTurn")}"><i class="fa-solid fa-hourglass-end"></i></button>`;
  }

  /* Menus */

  #buildFlyout(id) {
    if ( !this.actor ) return null;
    if ( id === "macros" ) return buildMacroFlyout();
    if ( id === "creatures" ) return (this._creatures.length > 1) ? buildCreatureFlyout(this._creatures, this.adapter, this.actor) : null;
    if ( id.startsWith("more-") ) return this.#buildMore(id.slice(5));
    return this.adapter.buttons?.find(b => b.id === id)?.flyout?.(this.actor, this.helpers) ?? null;
  }

  #buildMore(type) {
    const def = this.adapter.columns.find(c => c.id === type);
    const rest = (this._columns[type] ?? []).slice(this._shown[type] ?? 0);
    if ( !def || !rest.length ) return null;
    const spent = def.economy && (getEconomy(this.actor)?.[type] === false);
    const rows = rest.map(e => `<div class="qhud-row ${spent || isEmpty(e) ? "dim" : ""} ${this.#slotClass(e)}">
      <button type="button" class="qhud-row-main" data-action="use" data-item-id="${e.itemId}"
        data-activity-id="${e.activityId ?? ""}" ${this.#tooltip(e, "LEFT")}>
        <img src="${esc(e.img)}" alt=""><span class="qhud-row-name">${esc(e.name)}</span>${rowCount(e)}
      </button></div>`).join("");
    return `${flyoutHeader(t(def.label))}<div class="qhud-list qhud-scroll">${rows}</div>`;
  }

  /* Events */

  #activateListeners(roots) {
    const el = this.element;
    el.addEventListener("click", this.#guard("Bar click", ev => this.#onClick(ev)));
    el.addEventListener("contextmenu", ev => this.#onContext(ev));
    el.addEventListener("pointerover", ev => {
      const trigger = ev.target.closest("[data-flyout]");
      if ( trigger ) this.flyout.hover(trigger);
    });
    el.addEventListener("pointerout", ev => {
      const trigger = ev.target.closest("[data-flyout]");
      if ( trigger && !trigger.contains(ev.relatedTarget) && !this.flyout.isOpen ) this.flyout.cancelHover();
    });
    el.addEventListener("mousedown", ev => { if ( ev.button === 1 ) ev.preventDefault(); });
    el.addEventListener("auxclick", ev => this.#onAuxClick(ev));
    el.addEventListener("pointerdown", ev => {
      if ( (ev.button === 0) && ev.target.closest("[data-action='drag']") ) this.#startDrag(ev);
    });

    const release = () => { this._pressedAt = null; };
    for ( const root of roots ) {
      root.addEventListener("pointerdown", () => { this._pressedAt = Date.now(); });
      root.addEventListener("pointerover", ev => this.#outline(ev, true));
      root.addEventListener("pointerout", ev => this.#outline(ev, false));
    }
    for ( const type of ["pointerup", "pointercancel", "blur"] ) window.addEventListener(type, release);
  }

  /** Resting on the portrait or on a creature in the picker outlines its token on the map. */
  #outline(event, on) {
    const target = event.target.closest(".qhud-creature, .qhud-portrait");
    if ( !target || target.contains(event.relatedTarget) ) return;
    const token = target.dataset.token ? this._creatures.find(c => c.token.id === target.dataset.token)?.token : this.#token;
    highlightToken(token, on, event);
  }

  #onAuxClick(event) {
    const trigger = event.target.closest("[data-flyout]");
    if ( (event.button !== 1) || !trigger ) return;
    event.preventDefault();
    if ( this.flyout.state?.trigger === trigger ) this.flyout.togglePin();
    else this.flyout.open(trigger, { pinned: true });
  }

  async #onClick(event) {
    if ( !this.actor ) return;
    const macro = event.target.closest("[data-hotbar]");
    if ( macro ) {
      game.tooltip.deactivate();
      clickHotbar(macro.dataset.hotbar);
      // Mute and lock change the hotbar without redrawing it
      return this.render();
    }
    const trigger = event.target.closest("[data-flyout]");
    if ( trigger ) return this.#onTriggerClick(event, trigger);
    const target = event.target.closest("[data-action]");
    if ( target ) await this.#onAction(event, target);
  }

  #onTriggerClick(event, trigger) {
    event.preventDefault();
    const { state } = this.flyout;
    if ( event.shiftKey ) this.flyout.open(trigger, { pinned: true });
    else if ( (state?.trigger === trigger) && state.locked ) this.flyout.close();
    else this.flyout.openLocked(trigger);
  }

  async #onAction(event, target) {
    const { actor } = this;
    switch ( target.dataset.action ) {
      case "drag": return;
      case "sheet": return actor.sheet?.render(true);
      case "context":
        this._fullBar = !this._fullBar;
        return this.render();
      case "economy": return toggleSpent(actor, target.dataset.type);
      case "end-turn": return this.#endTurn(actor);
      case "use": return this.#use(event, target);
      case "prompt-decline": {
        const offer = this._state.prompt?.offer;
        return offer ? offer.settle({ status: "declined" }) : this.adapter.declinePrompt?.(actor);
      }
      default: return this.adapter.onAction?.(target.dataset.action, { ...target.dataset }, event, actor);
    }
  }

  async #endTurn(actor) {
    if ( Date.now() - this._endedTurnAt < END_TURN_MS ) return;
    this._endedTurnAt = Date.now();
    await getCombatant(actor)?.combat.nextTurn();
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
    if ( !target || !this.actor ) return;
    event.preventDefault();
    if ( target.dataset.action === "macro-page" ) {
      await ui.hotbar?.cyclePage(Number(target.dataset.direction));
      return this.flyout.refresh(this.element);
    }
    this.flyout.used();
    switch ( target.dataset.action ) {
      case "macro": return clickHotbar(target.dataset.hotbar);
      case "pick": return this.#pick(target.dataset.token, event);
      case "use": return this.#use(event, target);
      default: return this.adapter.onAction?.(target.dataset.action, { ...target.dataset }, event, this.actor);
    }
  }

  async #use(event, target) {
    game.tooltip.deactivate();
    const data = { ...target.dataset };
    // An offered reaction: answer the offer instead of starting a second use
    const { prompt } = this._state;
    const offered = prompt && findOffered(prompt.entries, data);
    if ( offered && prompt.offer ) return chooseOffer(prompt.offer, offered, data);
    if ( offered && this.adapter.answerPrompt?.(this.actor, offered, data) ) return;
    await this.adapter.use(this.actor, data, event);
  }

  /* Position */

  #position() {
    const el = this.element;
    if ( el.hidden ) return;
    placeCorners();
    const mode = getSetting("position");
    const scale = getAppearance().scale / 100;
    const width = el.offsetWidth * scale;
    const { left, top } = getSetting("freePosition");
    const isFree = (mode === "free") && Number.isFinite(left) && Number.isFinite(top);
    const place = isFree ? this.#placeFree({ left, top }, width, el.offsetHeight * scale) : placeBar(mode, width);
    this._scale = scale * place.fit;
    const fromTop = place.top !== undefined;
    el.style.transformOrigin = fromTop ? "0 0" : "0 100%";
    el.style.transform = `scale(${this._scale})`;
    el.style.left = `${Math.round(place.left)}px`;
    el.style.top = fromTop ? `${Math.round(place.top)}px` : "";
    el.style.bottom = fromTop ? "" : `${Math.round(place.bottom)}px`;
    this.#placePrompt();
  }

  #placeFree({ left, top }, width, height) {
    const { innerWidth, innerHeight } = window;
    const fit = Math.min(1, (innerWidth - 16) / width);
    return {
      fit,
      left: Math.max(0, Math.min(left, innerWidth - (width * fit))),
      top: Math.max(0, Math.min(top, innerHeight - (height * fit)))
    };
  }

  /** The reaction strip stands above the bar, or below it when there is no room. */
  #placePrompt() {
    const prompt = this.element.querySelector(".qhud-prompt");
    if ( !prompt ) return;
    prompt.classList.remove("below");
    prompt.classList.toggle("below", prompt.getBoundingClientRect().top < 0);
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
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      el.classList.remove("dragging");
    };
    const cancel = () => {
      stop();
      this.#position();
    };
    const up = async ev => {
      stop();
      // A click on the grip without moving keeps the current position mode
      if ( Math.hypot(ev.clientX - event.clientX, ev.clientY - event.clientY) < 4 ) return this.#position();
      await game.settings.set(MODULE_ID, "freePosition", { left: Math.round(ev.clientX - dx), top: Math.round(ev.clientY - dy) });
      if ( getSetting("position") !== "free" ) await game.settings.set(MODULE_ID, "position", "free");
      this.#position();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  }
}
