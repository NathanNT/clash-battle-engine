import {t} from "./i18n.js";

const byId = id => document.getElementById(id);
export const bottomTroops = () => document.documentElement.dataset.troopBar === "true";

export function nearestTile({left,top,right,bottom},x,y,available) {
  let near, distance = Infinity;
  for (let j=top; j<bottom; j++) for (let i=left; i<right; i++) {
    const d = (i-x)**2 + (j-y)**2;
    if (d < distance && available(i,j)) {
      near = {x:i,y:j};
      distance = d;
    }
  }
  return near;
}

export function drawAim(ctx,scale,project,keyTarget,refused) {
  ctx.save();
  ctx.lineWidth = 2.5 / scale;
  ctx.shadowColor = "#14141a";
  ctx.shadowBlur = 4;
  if (keyTarget) {
    const {x,y}=keyTarget;
    ctx.beginPath();
    for (const p of [project(x,y),project(x+1,y),project(x+1,y+1),project(x,y+1)]) ctx.lineTo(p.x,p.y);
    ctx.closePath();
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  }
  if (refused) {
    const p = project(refused.x + .5, refused.y + .5);
    const r = 9 / scale;
    ctx.strokeStyle = "#ff967d";
    ctx.beginPath();
    ctx.moveTo(p.x-r,p.y-r); ctx.lineTo(p.x+r,p.y+r);
    ctx.moveTo(p.x+r,p.y-r); ctx.lineTo(p.x-r,p.y+r);
    ctx.stroke();
    if (refused.near) {
      const q = project(refused.near.x+.5, refused.near.y+.5);
      ctx.strokeStyle = "#dcff88";
      ctx.setLineDash([4/scale,3/scale]);
      ctx.beginPath();
      ctx.arc(q.x,q.y,1.4*r,0,Math.PI*2);
      ctx.stroke();
    }
  }
  ctx.restore();
}
export function installDisplayMenu() {
  const displayToggle = byId("toggle-display");
  const setOpen = open => displayToggle.setAttribute("aria-expanded",String(open));
  const open = () => displayToggle.getAttribute("aria-expanded") === "true";
  displayToggle.onclick = () => setOpen(!open());
  document.addEventListener("pointerdown", e => {
    if (open() && !e.target.closest(".display-tools,#toggle-display")) setOpen(false);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && open()) {
      setOpen(false);
      displayToggle.focus();
    }
  });
}

function text(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function showBattleScore(stage, percent, stars, clock) {
  if (stage !== null) text(byId("trial-stage"), stage);
  text(byId("trial-clock"), clock);
  text(byId("trial-percent"), percent == null ? "—" : t("percent", {value:percent}));
  const rating = byId("trial-stars");
  const fill = (stars ?? 0) * 100 / 3 + "%";
  if (rating.style.getPropertyValue("--rating-fill") !== fill) rating.style.setProperty("--rating-fill", fill);
  text(byId("trial-star-count"), t("stars")+" "+(stars ?? "—")+"/3");
  const progress = byId("damage");
  if (progress.value !== (percent ?? 0)) progress.value = percent ?? 0;
}

// The tooltip lives outside the scrollable list and drawers. Touch users can
// inspect a card with a long press without also selecting or deploying it.
function cardHints(list, signal) {
  const tip = document.createElement("div");
  tip.id = "troop-hint";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.append(tip);
  let timer, current, held;
  const cardAt = event => event.target.closest("[data-hint]");
  function hide() {
    clearTimeout(timer);
    current?.removeAttribute("aria-describedby");
    current = null;
    tip.hidden = true;
  }
  function show(card) {
    hide();
    if (!card?.isConnected || !card.getClientRects().length) return;
    // The full-size cards already show the unit and level. Keep extra ability
    // and equipment details, and restore the full hint for cropped labels.
    const name = card.querySelector(".unit-details strong, :scope > span:not(.unit-initials)");
    // A fractional line height can round up by one pixel even on a single line.
    const clipped = name && (name.scrollHeight > name.clientHeight + 1 || name.scrollWidth > name.clientWidth + 1);
    const compact = card.closest(".troop-bar") || clipped;
    const hint = compact ? card.dataset.hint : card.getAttribute("aria-description");
    if (!hint) return;
    current = card;
    tip.textContent = hint;
    tip.hidden = false;
    if (compact) card.setAttribute("aria-describedby", tip.id);
    const r = card.getBoundingClientRect();
    const x = r.left + (r.width - tip.offsetWidth) / 2;
    tip.style.left = Math.max(6, Math.min(x, innerWidth - tip.offsetWidth - 6)) + "px";
    const above = r.top - tip.offsetHeight - 8;
    tip.style.top = (above >= 6 ? above : r.bottom + 8) + "px";
  }
  list.addEventListener("pointerover", e => {
    const card = cardAt(e);
    if (e.pointerType === "mouse" && card && !card.contains(e.relatedTarget)) show(card);
  }, {signal});
  list.addEventListener("pointerout", e => {
    if (e.pointerType === "mouse" && !current?.contains(e.relatedTarget)) hide();
  }, {signal});
  list.addEventListener("focusin", e => {
    if (e.target.matches(":focus-visible")) show(cardAt(e));
  }, {signal});
  list.addEventListener("focusout", hide, {signal});
  document.addEventListener("pointerdown", e => {
    hide();
    held = null;
    const card = cardAt(e);
    if (card && list.contains(card) && e.pointerType !== "mouse") {
      timer = setTimeout(() => { held = card; show(card); }, 450);
    }
  }, {signal, capture:true});
  document.addEventListener("pointerup", () => clearTimeout(timer), {signal});
  list.addEventListener("pointercancel", hide, {signal});
  list.addEventListener("contextmenu", e => { if (cardAt(e)) e.preventDefault(); }, {signal});
  list.addEventListener("click", e => {
    if (held && cardAt(e) === held) {
      e.preventDefault();
      e.stopImmediatePropagation();
      held = null;
    } else hide();
  }, {signal, capture:true});
  document.addEventListener("keydown", e => { if (e.key === "Escape") hide(); }, {signal});
  document.addEventListener("scroll", hide, {signal, capture:true});
  window.addEventListener("resize", hide, {signal});
  signal.addEventListener("abort", () => { hide(); tip.remove(); });
  return hide;
}

// Move the original buttons so selection, keyboard controls, remaining
// counts and power cooldowns have a single source in either layout.
export function troopBar(container, roster, onChange, reserve) {
  const controller = new AbortController();
  const {signal} = controller;
  let list = roster;
  const slots = new Map();
  for (const cards of [roster, reserve].filter(Boolean)) {
    const slot = document.createComment("deployment cards");
    cards.before(slot);
    slots.set(cards, slot);
  }
  const bar = document.createElement("div");
  bar.className = "troop-bar";
  bar.hidden = true;
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", t("deploy_heading"));
  const actions = document.createElement("div");
  actions.className = "bar-actions";
  function arrow(direction) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bar-arrow";
    button.setAttribute("aria-label", t(direction < 0 ? "troop_bar_back" : "troop_bar_next"));
    button.textContent = direction < 0 ? "‹" : "›";
    button.onclick = () => list.scrollBy({left:direction * Math.max(64, list.clientWidth - 64)});
    return button;
  }
  const back = arrow(-1), next = arrow(1);
  bar.append(back, next, actions);
  container.append(bar);
  const hideHint = cardHints(container.parentElement, signal);
  let frame = 0;
  function measure() {
    frame = 0;
    if (bar.hidden) return;
    const arrows = back.hidden ? 0 : 2 * (back.offsetWidth + parseFloat(getComputedStyle(bar).gap));
    const overflow = list.scrollWidth > list.clientWidth + arrows + 1;
    back.hidden = next.hidden = !overflow;
    back.disabled = list.scrollLeft < 1;
    next.disabled = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
  }
  function schedule() {
    if (!bar.hidden && !frame) frame = requestAnimationFrame(measure);
  }
  const observer = new ResizeObserver(schedule);
  const changes = new MutationObserver(() => { hideHint(); schedule(); });
  for (const cards of slots.keys()) {
    observer.observe(cards);
    changes.observe(cards, {childList:true});
    cards.addEventListener("scroll", schedule, {signal});
  }
  bar.addEventListener("wheel", e => {
    if (bar.hidden || e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY) ||
        list.scrollWidth <= list.clientWidth) return;
    e.preventDefault();
    list.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
  }, {signal, passive:false});
  document.addEventListener("playground-troop-bar", onChange, {signal});
  return {
    sync(enabled, shortcuts = [], reviewing = false) {
      const desired = reviewing ? reserve : roster;
      if (desired !== list) {
        slots.get(list).after(list);
        list = desired;
        bar.hidden = true;
      }
      const show = enabled && bottomTroops() && !list.hidden && list.childElementCount > 0;
      if (show === bar.hidden) {
        hideHint();
        bar.hidden = !show;
        if (show) {
          next.before(list);
          schedule();
        } else slots.get(list).after(list);
      }
      if (!show) return;
      const visible = shortcuts.filter(Boolean);
      for (const [i, {source, label}] of visible.entries()) {
        const button = actions.children[i] ?? document.createElement("button");
        if (!button.parentElement) {
          button.type = "button";
          actions.append(button);
        }
        text(button, label ? t(label) : source.textContent);
        button.disabled = source.disabled;
        const description = source.textContent.trim();
        if (description === button.textContent) button.removeAttribute("title");
        else if (button.title !== description) button.title = description;
        button.onclick = () => source.click();
      }
      while (actions.children.length > visible.length) actions.lastChild.remove();
    },
    close() {
      controller.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
      changes.disconnect();
      for (const [cards, slot] of slots) slot.replaceWith(cards);
      bar.remove();
    }
  };
}
