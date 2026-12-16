// The play button discloses the same village choices on all three pages.
const trigger = document.getElementById("mode-play");
const menu = document.getElementById("village-source");
const group = trigger.closest(".play-menu");

function expand(open) {
  trigger.setAttribute("aria-expanded", String(open));
  menu.hidden = !open;
}
trigger.addEventListener("click", () => expand(menu.hidden));
menu.addEventListener("click", event => {
  if (!event.target.closest("button, a")) return;
  expand(false);
  trigger.focus({preventScroll: true});
}, true);
document.addEventListener("pointerdown", event => {
  if (!menu.hidden && !group.contains(event.target)) expand(false);
});
document.addEventListener("focusin", event => {
  if (!menu.hidden && !group.contains(event.target)) expand(false);
});
group.addEventListener("keydown", event => {
  if (event.key === "Escape" && !menu.hidden) {
    event.preventDefault();
    event.stopPropagation();
    expand(false);
    trigger.focus();
    return;
  }
  if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
  event.preventDefault();
  expand(true);
  const items = [...menu.querySelectorAll("button:not(:disabled), a[href]")].filter(item => !item.hidden);
  let index = items.indexOf(document.activeElement);
  if (event.key === "ArrowDown") index = (index + 1) % items.length;
  else index = index <= 0 ? items.length - 1 : index - 1;
  items[index]?.focus();
});
window.addEventListener("pagehide", () => expand(false));

const info=document.getElementById("deployment-info");
if(info) {
  const tip=document.getElementById(info.getAttribute("aria-controls"));
  let pinned=false;
  function display(open) {
    if(!open) pinned=false;
    tip.hidden=!open;
    if(open) {
      const area=info.closest(".inference-setup, .local-scroll").getBoundingClientRect();
      const heading=info.parentElement.getBoundingClientRect();
      const below=Math.min(area.bottom,innerHeight)-heading.bottom;
      const above=heading.top-Math.max(area.top,0);
      tip.classList.toggle("above",below<tip.offsetHeight+6 && above>below);
    }
    info.setAttribute("aria-expanded",String(open));
  }
  info.onclick=()=>{ pinned=!pinned || tip.hidden; display(pinned); };
  info.onpointerenter=e=>{ if(e.pointerType==="mouse") display(true); };
  info.onpointerleave=e=>{ if(e.pointerType==="mouse" && !pinned) display(false); };
  info.onblur=()=>display(false);
  info.onfocus=()=>{ if(info.matches(":focus-visible")) display(true); };
  document.addEventListener("pointerdown",e=>{ if(!info.parentElement.contains(e.target)) display(false); });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape" && !tip.hidden) {
      event.preventDefault();
      event.stopPropagation();
      display(false);
    }
  },true);
}

// Keep keyboard navigation inside an open side panel while it covers the map.
export function handleDrawerKey(event,panel,toggle) {
  if(event.defaultPrevented || document.querySelector("dialog[open]")) return;
  if(event.key==="Escape") {
    toggle.click();
    return;
  }
  if(event.key!=="Tab") return;
  const controls=[...panel.querySelectorAll("button, a[href], input, select, summary, [tabindex]")]
    .filter(el=>el.tabIndex>=0 && !el.matches(":disabled") && el.getClientRects().length);
  if(toggle.getAttribute("aria-controls")==="village-panel") controls.unshift(toggle);
  const first=controls[0], last=controls.at(-1);
  if(!controls.includes(document.activeElement) || document.activeElement===(event.shiftKey?first:last)) {
    event.preventDefault();
    (event.shiftKey?last:first)?.focus();
  }
}

// The same switcher travels with the plan, in both editing and play.
export function setupVillagePicker(catalogue) {
  const field=document.querySelector("#village-picker select");
  const anchor=document.getElementById("village-trigger");
  const popup=document.getElementById("village-choices");
  const halls={home:"Town Hall",capital:"Capital Hall",builder:"Builder Hall"};
  const buttons=[...field.options].map(option=>{
    const choice=document.createElement("button");
    choice.type="button";
    choice.value=option.value;
    const art=document.createElement("canvas");
    art.setAttribute("aria-hidden","true");
    choice.append(art,option.text);
    choice.onclick=()=>{
      popup.hidePopover();
      if(field.value!==option.value) {
        field.value=option.value;
        field.dispatchEvent(new Event("change",{bubbles:true}));
      }
      anchor.focus({preventScroll:true});
    };
    return choice;
  });
  popup.replaceChildren(...buttons);
  let preview;
  function draw(canvas,kind) {
    const hall=catalogue?.modes[kind]?.[halls[kind]];
    if(preview && hall) preview(canvas,hall,kind==="home"?Math.min(18,hall.hp.length):hall.hp.length);
  }
  function refresh() {
    const label=field.selectedOptions[0].text;
    anchor.querySelector("span").textContent=label;
    anchor.setAttribute("aria-label",field.getAttribute("aria-label")+" · "+label);
    draw(anchor.querySelector("canvas"),field.value);
    for(const button of buttons) button.setAttribute("aria-pressed",String(button.value===field.value));
  }
  refresh();
  Promise.all([import("./village-art.js"),catalogue??fetch("/api/village-catalogue").then(r=>r.json())])
    .then(([art,data])=>{
      preview=art.preview;
      catalogue=data;
      for(const button of buttons) draw(button.firstElementChild,button.value);
      refresh();
    }).catch(()=>{anchor.querySelector("canvas").hidden=true;});
  function position() {
    const r=anchor.getBoundingClientRect();
    popup.style.left=Math.max(8,Math.min(innerWidth-popup.offsetWidth-8,r.left-5))+"px";
    popup.style.top=Math.max(6,Math.min(innerHeight-popup.offsetHeight-6,r.bottom+10))+"px";
  }
  popup.addEventListener("toggle",()=>{
    const open=popup.matches(":popover-open");
    anchor.setAttribute("aria-expanded",String(open));
    if(open) {
      position();
      buttons[field.selectedIndex].focus({preventScroll:true});
      window.addEventListener("resize",position);
    } else window.removeEventListener("resize",position);
  });
  popup.addEventListener("keydown",event=>{
    const i=buttons.indexOf(document.activeElement);
    if(event.key==="Escape") {
      event.preventDefault();
      event.stopPropagation();
      popup.hidePopover();
      anchor.focus({preventScroll:true});
      return;
    }
    if(event.key==="Tab") { popup.hidePopover(); return; }
    if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const previous=event.key==="ArrowUp" || event.key==="ArrowLeft";
    const next=event.key==="Home"?0:event.key==="End"?buttons.length-1:
      (i+(previous?-1:1)+buttons.length)%buttons.length;
    buttons[next].focus();
  });
  return refresh;
}
