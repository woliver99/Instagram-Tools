export function gaussian(min, max, skew = 1) {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();

  let num = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  num = num / 10.0 + 0.5;

  if (num > 1 || num < 0) {
    return gaussian(min, max, skew);
  }

  num = Math.pow(num, skew);
  num *= max - min;
  num += min;
  return Math.floor(num);
}

export function sleep(min, max) {
  return new Promise((resolve) => setTimeout(resolve, gaussian(min, max)));
}

export async function realisticClick(element) {
  if (!element) return;
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  await sleep(50, 150);
  const mouseOpts = { bubbles: true, cancelable: true, view: window };
  element.dispatchEvent(new MouseEvent("mousedown", mouseOpts));
  await sleep(20, 80);
  element.dispatchEvent(new MouseEvent("mouseup", mouseOpts));
  element.dispatchEvent(new MouseEvent("click", mouseOpts));
}
