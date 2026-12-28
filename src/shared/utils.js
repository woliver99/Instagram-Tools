export const CONFIG = {
  appName: "Instagram Tools",
  logPrefix: "[Instagram Tools]",
  virtualRoute: "/instagram-tools",
  cleanerRoutes: [
    "/your_activity/interactions/likes",
    "/your_activity/interactions/comments",
  ],
  igAppId: "936619743392459",
  igAsbdId: "359341",
};

export const STORAGE_KEYS = {
  relationsConfig: "ig_tools_relations_config",
  cleanerConfig: "ig_tools_cleaner_config",
  cleanerRunning: "ig_tools_cleaner_running",
  cleanerTotal: "ig_tools_cleaner_total",
  cleanerForceOpen: "ig_tools_force_open",
};

export function getCookie(name) {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) {
    return parts.pop().split(";").shift();
  }
  return undefined;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function injectStyles(id, cssText) {
  if (document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = cssText;
  document.head.appendChild(style);
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
