/**
 * Flyouts: panels that open over a bar button.
 *
 * - Resting the pointer on a button opens its flyout after the "hoverDelay" setting.
 * - Moving more than LEAVE_BUFFER px away from both closes an unlocked flyout.
 * - A click or middle click locks it open (accent border); a locked flyout stays until
 *   a right click on it, Esc, or another click on its button.
 * - On touch screens a tap opens it already locked.
 */
import { getSetting } from "./settings.mjs";
import { dropOrphanTooltip } from "./helpers.mjs";

const LEAVE_BUFFER = 50;

export class Flyout {
  /**
   * @param {object} options
   * @param {Function} options.build  (id) => HTMLElement|string: builds the content for a trigger id.
   * @param {Function} options.onClick  (event, element) => void: click handler for content.
   * @param {Function} [options.onContext]  (event, element) => boolean: right click on content; return true if handled.
   */
  constructor({ build, onClick, onContext }) {
    this.build = build;
    this.onClick = onClick;
    this.onContext = onContext;
    this.element = document.createElement("div");
    this.element.id = "quickened-hud-flyout";
    this.element.className = "themed theme-dark";
    this.element.hidden = true;
    document.body.append(this.element);

    /** @type {{id: string, trigger: HTMLElement, locked: boolean}|null} */
    this.state = null;
    this._timer = null;

    this.element.addEventListener("click", ev => this.onClick(ev, this.element));
    this.element.addEventListener("contextmenu", ev => this.#onContext(ev));
    this.element.addEventListener("mousedown", ev => { if ( ev.button === 1 ) ev.preventDefault(); });
    this.element.addEventListener("auxclick", ev => {
      if ( ev.button !== 1 ) return;
      ev.preventDefault();
      this.toggleLock();
    });
    this._onPointerMove = this.#onPointerMove.bind(this);
    this._onKeyDown = this.#onKeyDown.bind(this);
    document.addEventListener("pointermove", this._onPointerMove, { passive: true });
    document.addEventListener("keydown", this._onKeyDown);
  }

  get isOpen() {
    return !!this.state;
  }

  /* -------------------------------------------- */

  /** Start the hover delay for a trigger. */
  hover(trigger) {
    if ( this.state?.locked ) return;
    if ( this.state?.trigger === trigger ) return;
    clearTimeout(this._timer);
    // Switching between triggers while one is open is immediate
    const delay = this.state ? 0 : getSetting("hoverDelay");
    this._timer = setTimeout(() => this.open(trigger), delay);
  }

  /** Cancel a pending hover-open. */
  cancelHover() {
    clearTimeout(this._timer);
  }

  /**
   * Open the flyout for a trigger.
   * @param {HTMLElement} trigger
   * @param {object} [options]
   * @param {boolean} [options.locked]
   */
  open(trigger, { locked=false }={}) {
    clearTimeout(this._timer);
    const id = trigger.dataset.flyout;
    const content = this.build(id);
    if ( !content ) return this.close();
    this.state = { id, trigger, locked };
    this.#fill(content);
    this.element.hidden = false;
    this.element.classList.toggle("locked", locked);
    for ( const t of document.querySelectorAll("#quickened-hud [data-flyout]") ) t.classList.toggle("active", t === trigger);
    this.#position();
  }

  /**
   * Rebuild the open flyout's content after the bar redrew (its trigger element was replaced).
   * @param {HTMLElement} root  The bar, to find the new trigger in.
   */
  refresh(root) {
    if ( !this.state ) return;
    const trigger = root.querySelector(`[data-flyout="${this.state.id}"]`);
    if ( !trigger ) return this.close();
    this.state.trigger = trigger;
    trigger.classList.add("active");
    const content = this.build(this.state.id);
    if ( !content ) return this.close();
    const scroll = [...this.element.querySelectorAll(".qhud-scroll")].map(e => e.scrollTop);
    this.#fill(content);
    this.element.querySelectorAll(".qhud-scroll").forEach((e, i) => e.scrollTop = scroll[i] ?? 0);
    this.#position();
  }

  close() {
    clearTimeout(this._timer);
    if ( !this.state ) return;
    this.state.trigger?.classList.remove("active");
    this.state = null;
    this.element.hidden = true;
    this.element.classList.remove("locked");
    this.element.replaceChildren();
    dropOrphanTooltip();
  }

  toggleLock() {
    if ( !this.state ) return;
    this.state.locked = !this.state.locked;
    this.element.classList.toggle("locked", this.state.locked);
  }

  /** Lock if open on this trigger, otherwise open locked. */
  openLocked(trigger) {
    if ( this.state?.trigger === trigger ) {
      this.state.locked = true;
      this.element.classList.add("locked");
    }
    else this.open(trigger, { locked: true });
  }

  /* -------------------------------------------- */

  #fill(content) {
    if ( typeof content === "string" ) this.element.innerHTML = content;
    else this.element.replaceChildren(content);
  }

  /** Place the flyout above the trigger (below it when the bar sits at the top), inside the window. */
  #position() {
    const trigger = this.state?.trigger;
    if ( !trigger ) return;
    const t = trigger.getBoundingClientRect();
    const bar = document.getElementById("quickened-hud")?.getBoundingClientRect() ?? t;
    const el = this.element;
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.maxHeight = "";
    const f = el.getBoundingClientRect();
    const margin = 8;
    const spaceAbove = bar.top - margin * 2;
    const spaceBelow = window.innerHeight - bar.bottom - margin * 2;
    const above = spaceAbove >= Math.min(f.height, spaceBelow) || spaceAbove > spaceBelow;
    const maxH = Math.max(120, Math.min(window.innerHeight * 0.6, above ? spaceAbove : spaceBelow));
    el.style.maxHeight = `${maxH}px`;
    const h = Math.min(f.height, maxH);
    let left = t.left + (t.width / 2) - (f.width / 2);
    left = Math.max(margin, Math.min(left, window.innerWidth - f.width - margin));
    const top = above ? (bar.top - h - margin) : (bar.bottom + margin);
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  /** Close an unlocked flyout once the pointer is more than 50 px from both the flyout and its trigger. */
  #onPointerMove(event) {
    if ( !this.state || this.state.locked ) return;
    const { clientX: x, clientY: y } = event;
    const near = rect => (x >= rect.left - LEAVE_BUFFER) && (x <= rect.right + LEAVE_BUFFER)
      && (y >= rect.top - LEAVE_BUFFER) && (y <= rect.bottom + LEAVE_BUFFER);
    const inside = rect => (x >= rect.left) && (x <= rect.right) && (y >= rect.top) && (y <= rect.bottom);
    const f = this.element.getBoundingClientRect();
    const t = this.state.trigger.getBoundingClientRect();
    // The gap between trigger and flyout counts as inside, whether the flyout is above or below
    const gapTop = Math.min(f.bottom, t.bottom);
    const gapBottom = Math.max(f.top, t.top);
    const bridge = new DOMRect(Math.min(f.left, t.left), gapTop,
      Math.max(f.right, t.right) - Math.min(f.left, t.left), Math.max(0, gapBottom - gapTop));
    if ( inside(f) || inside(t) || inside(bridge) ) return;
    if ( !near(f) && !near(t) ) this.close();
  }

  #onKeyDown(event) {
    // While something is placed on the canvas, Esc cancels the placement, not the flyout
    if ( document.body.classList.contains("qhud-placing") ) return;
    if ( (event.key === "Escape") && this.state ) {
      event.stopPropagation();
      event.preventDefault();
      this.close();
    }
  }

  #onContext(event) {
    event.preventDefault();
    if ( this.onContext?.(event, this.element) ) return;
    if ( this.state?.locked ) this.close();
  }
}
