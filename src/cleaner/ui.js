import { STORAGE_KEYS, injectStyles } from "../shared/utils.js";
import cleanerStyles from "./styles.css?inline";

const PANEL_ID = "ig-tools-cleaner-panel";
const STYLE_ID = "ig-tools-cleaner-styles";

export function createCleanerUI({
  appConfig,
  state,
  onToggle,
  onClose,
  onResume,
}) {
  const ui = {
    init() {
      if (document.getElementById(PANEL_ID)) return false;
      injectStyles(STYLE_ID, cleanerStyles);

      const div = document.createElement("div");
      div.id = PANEL_ID;
      div.innerHTML = `
        <div class="ui-head">
          <div class="ui-title">Interaction Cleaner <span class="ui-badge">BETA</span></div>
          <div class="ui-ctrls"><span id="ui-min">−</span><span id="ui-close">×</span></div>
        </div>
        <div class="ui-body" id="ui-body-content">
          <div class="ui-grid">
            <div class="ui-card"><div class="ui-card-val" id="val-session" style="color:#2997FF">0</div><div class="ui-card-lbl">Current</div></div>
            <div class="ui-card"><div class="ui-card-val" id="val-total" style="color:#30D158">${state.lifetimeCount}</div><div class="ui-card-lbl">Total</div></div>
          </div>
          <div class="ui-log-box" id="ui-logs"><div class="ui-log-item log-info">&gt; Ready to clean</div></div>
          <div class="ui-row"><label>Safety Profile</label><select id="set-profile"><option value="human">Human</option><option value="stealth">Stealth</option><option value="speed">Speed</option><option value="machine">Machine</option></select></div>
          <div class="ui-row"><label>Action Limit</label><input id="set-limit" type="number" value="${appConfig.sessionLimit}"></div>
          <button id="btn-main">INITIALIZE CLEANER</button>
        </div>
      `;
      document.body.appendChild(div);

      document.getElementById("btn-main").onclick = onToggle;
      document.getElementById("ui-close").onclick = () => {
        div.remove();
        onClose();
      };
      document.getElementById("ui-min").onclick = () => {
        const body = document.getElementById("ui-body-content");
        state.isMinimized = !state.isMinimized;
        body.style.display = state.isMinimized ? "none" : "block";
      };

      const profileSelect = document.getElementById("set-profile");
      profileSelect.value = appConfig.profile;
      profileSelect.onchange = (e) => {
        appConfig.profile = e.target.value;
        this.save();
      };

      const limitInput = document.getElementById("set-limit");
      limitInput.onchange = (e) => {
        const parsed = parseInt(e.target.value, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          appConfig.sessionLimit = parsed;
          this.save();
        }
      };

      if (state.isActive) {
        this.setButtonState("STOP PROCESS", true);
        this.addLog("Recovering previous session...", "warn");
        onResume();
      }
      return true;
    },

    addLog(msg, type = "info") {
      const box = document.getElementById("ui-logs");
      if (!box) return;
      const item = document.createElement("div");
      item.className = `ui-log-item log-${type}`;
      const time = new Date().toLocaleTimeString().split(" ")[0];
      item.innerText = `[${time}] ${msg}`;
      box.prepend(item);
      if (box.children.length > 50) box.lastChild.remove();
    },

    updateStats(sessionCount, lifetimeCount) {
      const sessionEl = document.getElementById("val-session");
      const totalEl = document.getElementById("val-total");
      if (sessionEl) sessionEl.innerText = sessionCount;
      if (totalEl) totalEl.innerText = lifetimeCount;
    },

    setButtonState(text, active = false) {
      const btn = document.getElementById("btn-main");
      if (!btn) return;
      btn.innerText = text;
      btn.classList.toggle("active", active);
    },

    save() {
      localStorage.setItem(
        STORAGE_KEYS.cleanerConfig,
        JSON.stringify(appConfig),
      );
    },
  };

  return ui;
}
