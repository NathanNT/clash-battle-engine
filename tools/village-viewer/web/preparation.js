const status = document.getElementById("view-message");
const icon = document.getElementById("preparation-animation");
const minimumDuration = 3 * 520; // Three loops of the original tile animation.

async function firstPaint() {
  // Loading data and decoding the GIF can finish in either order.
  await icon.decode().catch(() => {});
  await new Promise(resolve => requestAnimationFrame(resolve));
  return new Promise(resolve => requestAnimationFrame(resolve));
}

let visibleFrom = firstPaint();
let revision = 0, timer;

export function message(text, error = false, preparing = false) {
  const current = ++revision;
  clearTimeout(timer);
  if (!text) {
    if (status.hidden || icon.hidden) {
      status.hidden = true;
      return;
    }
    visibleFrom.then(start => {
      if (current !== revision) return;
      const delay = Math.max(0, start + minimumDuration - performance.now());
      timer = setTimeout(() => { status.hidden = true; }, delay);
    });
    return;
  }
  status.hidden = false;
  status.classList.toggle("error", error);
  icon.hidden = !preparing;
  document.getElementById("view-message-text").textContent = text;
  if (preparing) visibleFrom = firstPaint();
}

// Cached boards and catalogues can be installed within a single frame.
export function showTransition(text) {
  message(text, false, true);
  message("");
}
