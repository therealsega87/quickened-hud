import { getSetting } from "./settings.mjs";
import { dropOrphanTooltip, isPlacing } from "./helpers.mjs";
import { getAppearance } from "./appearance.mjs";

/** How far the pointer can stray, in pixels, before a menu opened by hovering closes. */
const LEAVE_BUFFER = 50;

/**
 * Menus over the bar's buttons. Opened by hovering, one closes when the pointer leaves. A click on its button
 * locks it until something in it is used; a middle click or Shift+click pins it, and it survives uses too.
 */
export class Flyout {
  /**
   * @param {object} options
   * @param {(id: string) => HTMLElement|string|null} options.build
   * @param {(event: Event) => void} options.onClick
   */
  constructor({ build, onClick }) {
    this.build = build;
    this.element = document.createElement("div");
    this.element.id = "quickened-hud-flyout";
    this.element.className = "themed theme-dark";
    this.element.hidden = true;
    document.body.append(this.element);

    /** @type {{id: string, trigger: HTMLElement, locked: boolean, pinned: boolean}|null} */
    this.state = null;
    this._timer = null;

    this.element.addEventListener("click", onClick);
    this.element.addEventListener("contextmenu", ev => this.#onContext(ev));
    this.element.addEventListener("mousedown", ev => { if ( ev.button === 1 ) ev.preventDefault(); });
    this.element.addEventListener("auxclick", ev => {
      if ( ev.button !== 1 ) return;
      ev.preventDefault();
      this.togglePin();
    });
    document.addEventListener("pointermove", ev => this.#onPointerMove(ev), { passive: true });
    document.addEventListener("keydown", ev => this.#onKeyDown(ev));
  }

  get isOpen() {
    return !!this.state;
  }

  hover(trigger) {
    if ( this.state?.locked ) return;
    if ( this.state?.trigger === trigger ) return;
    clearTimeout(this._timer);
    // Switching between triggers while one is open is immediate
    const delay = this.state ? 0 : getSetting("hoverDelay");
    this._timer = setTimeout(() => this.open(trigger), delay);
  }

  cancelHover() {
    clearTimeout(this._timer);
  }

  open(trigger, { locked=false, pinned=false }={}) {
    clearTimeout(this._timer);
    const id = trigger.dataset.flyout;
    // The bar may have been redrawn during the hover delay
    if ( !trigger.isConnected ) trigger = document.querySelector(`#quickened-hud [data-flyout="${id}"]`);
    if ( !trigger ) return this.close();
    const content = this.build(id);
    if ( !content ) return this.close();
    this.state = { id, trigger, locked: locked || pinned, pinned };
    this.#fill(content);
    this.element.hidden = false;
    this.element.classList.toggle("pinned", pinned);
    for ( const t of document.querySelectorAll("#quickened-hud [data-flyout]") ) t.classList.toggle("active", t === trigger);
    this.#position();
  }

  /** Rebuild the content after the bar redrew: its trigger element was replaced. */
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
    this.element.classList.remove("pinned");
    this.element.replaceChildren();
    dropOrphanTooltip();
  }

  togglePin() {
    if ( !this.state ) return;
    const pinned = !this.state.pinned;
    this.state.pinned = this.state.locked = pinned;
    this.element.classList.toggle("pinned", pinned);
  }

  openLocked(trigger) {
    if ( this.state?.trigger === trigger ) this.state.locked = true;
    else this.open(trigger, { locked: true });
  }

  used() {
    if ( !this.state?.pinned ) this.close();
  }

  #fill(content) {
    if ( typeof content === "string" ) this.element.innerHTML = content;
    else this.element.replaceChildren(content);
  }

  #position() {
    const trigger = this.state?.trigger;
    if ( !trigger ) return;
    const t = trigger.getBoundingClientRect();
    const bar = document.getElementById("quickened-hud")?.getBoundingClientRect() ?? t;
    const el = this.element;
    const scale = getAppearance().scale / 100;
    el.style.transformOrigin = "0 0";
    el.style.transform = `scale(${scale})`;
    el.style.maxWidth = `${(window.innerWidth - 16) / scale}px`;
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.maxHeight = "";
    const f = el.getBoundingClientRect();
    const margin = 8;
    const spaceAbove = bar.top - margin * 2;
    const spaceBelow = window.innerHeight - bar.bottom - margin * 2;
    const above = spaceAbove >= Math.min(f.height, spaceBelow) || spaceAbove > spaceBelow;
    const maxH = Math.max(120, Math.min(window.innerHeight * 0.75, above ? spaceAbove : spaceBelow));
    // Rectangles are measured scaled, max-height applies before scaling
    el.style.maxHeight = `${maxH / scale}px`;
    const h = Math.min(f.height, maxH);
    let left = t.left + (t.width / 2) - (f.width / 2);
    left = Math.max(margin, Math.min(left, window.innerWidth - f.width - margin));
    const top = above ? (bar.top - h - margin) : (bar.bottom + margin);
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  #onPointerMove(event) {
    if ( !this.state || this.state.locked ) return;
    const { clientX: x, clientY: y } = event;
    const near = rect => (x >= rect.left - LEAVE_BUFFER) && (x <= rect.right + LEAVE_BUFFER)
      && (y >= rect.top - LEAVE_BUFFER) && (y <= rect.bottom + LEAVE_BUFFER);
    const f = this.element.getBoundingClientRect();
    const t = this.state.trigger.getBoundingClientRect();
    // The gap between trigger and flyout counts as inside, whether the flyout is above or below
    const gapTop = Math.min(f.bottom, t.bottom);
    const gapBottom = Math.max(f.top, t.top);
    const bridge = new DOMRect(Math.min(f.left, t.left), gapTop,
      Math.max(f.right, t.right) - Math.min(f.left, t.left), Math.max(0, gapBottom - gapTop));
    const onBridge = (x >= bridge.left) && (x <= bridge.right) && (y >= bridge.top) && (y <= bridge.bottom);
    if ( !onBridge && !near(f) && !near(t) ) this.close();
  }

  #onKeyDown(event) {
    // While something is placed on the canvas, Esc cancels the placement, not the flyout
    if ( isPlacing() ) return;
    if ( (event.key === "Escape") && this.state ) {
      event.stopPropagation();
      event.preventDefault();
      this.close();
    }
  }

  #onContext(event) {
    event.preventDefault();
    // Macros have a menu of their own
    if ( event.target.closest(".qhud-macro-row") ) return;
    this.close();
  }
}
