import { sleep } from "./humanizer.js";

export function normalize(text) {
  return (text || "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function findNode(text, { exact = false } = {}) {
  if (!text) return null;
  const target = normalize(text);
  const candidates = document.querySelectorAll(
    'div[role="button"], button, a, span, li, [role="menuitem"], [role="option"], h2, h3, label, svg',
  );
  for (const el of candidates) {
    let content = normalize(el.textContent);
    const aria = normalize(el.getAttribute("aria-label"));
    if (!content && aria) content = aria;
    if (!content) continue;
    if (exact ? content === target : content.includes(target)) {
      return el;
    }
  }
  return null;
}

export async function waitForNode(text, timeoutMs = 15000, isActive = () => true) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!isActive()) return null;
    const el = findNode(text);
    if (el) return el;
    await sleep(350, 600);
  }
  return null;
}

export async function waitForAriaLabel(
  label,
  timeoutMs = 5000,
  isActive = () => true,
) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!isActive()) return null;
    const el = document.querySelector(`[aria-label="${label}"]`);
    if (el) return el;
    await sleep(350, 600);
  }
  return null;
}

export function getScrollContainer() {
  const main = document.querySelector('main[role="main"]');
  if (main && main.scrollHeight > window.innerHeight) return main;
  return window;
}

export async function deepScroll() {
  const container = getScrollContainer();
  const target = container === window ? document.body : container;
  target.dispatchEvent(new WheelEvent("wheel", { deltaY: 800, bubbles: true }));
  if (container.scrollTo) {
    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  } else {
    window.scrollTo({
      top: document.body.scrollHeight,
      behavior: "smooth",
    });
  }
}

export async function activeWait(durationMs, isActive = () => true) {
  const start = Date.now();
  const container = getScrollContainer();
  while (Date.now() - start < durationMs) {
    if (!isActive()) return;
    if (container.scrollBy) container.scrollBy(0, -200);
    else window.scrollBy(0, -200);
    await sleep(300, 500);
    if (container.scrollBy) container.scrollBy(0, 400);
    else window.scrollBy(0, 400);
    await sleep(300, 500);
  }
}

export function interactDirect(el) {
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => el.click(), 100);
}
