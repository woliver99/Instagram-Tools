// ==UserScript==
// @name         Instagram Tools
// @version      2.0.0
// @description  Manage Instagram followers and bulk-clean interaction history.
// @match        https://www.instagram.com/*
// @grant        none
// ==/UserScript==

(function() {
	"use strict";
	var CONFIG = {
		appName: "Instagram Tools",
		logPrefix: "[Instagram Tools]",
		virtualRoute: "/instagram-tools",
		cleanerRoutes: ["/your_activity/interactions/likes", "/your_activity/interactions/comments"],
		igAppId: "936619743392459",
		igAsbdId: "359341"
	};
	var STORAGE_KEYS = {
		relationsConfig: "ig_tools_relations_config",
		cleanerConfig: "ig_tools_cleaner_config",
		cleanerRunning: "ig_tools_cleaner_running",
		cleanerTotal: "ig_tools_cleaner_total",
		cleanerForceOpen: "ig_tools_force_open"
	};
	function getCookie(name) {
		const parts = `; ${document.cookie}`.split(`; ${name}=`);
		if (parts.length === 2) return parts.pop().split(";").shift();
	}
	function sleep$1(ms) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}
	function injectStyles(id, cssText) {
		if (document.getElementById(id)) return;
		const style = document.createElement("style");
		style.id = id;
		style.textContent = cssText;
		document.head.appendChild(style);
	}
	function escapeHtml(value) {
		return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;").replaceAll("'", "&#39;");
	}
	function gaussian(min, max, skew = 1) {
		let u = 0;
		let v = 0;
		while (u === 0) u = Math.random();
		while (v === 0) v = Math.random();
		let num = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
		num = num / 10 + .5;
		if (num > 1 || num < 0) return gaussian(min, max, skew);
		num = Math.pow(num, skew);
		num *= max - min;
		num += min;
		return Math.floor(num);
	}
	function sleep(min, max) {
		return new Promise((resolve) => setTimeout(resolve, gaussian(min, max)));
	}
	async function realisticClick(element) {
		if (!element) return;
		element.scrollIntoView({
			behavior: "smooth",
			block: "center"
		});
		await sleep(50, 150);
		const mouseOpts = {
			bubbles: true,
			cancelable: true,
			view: window
		};
		element.dispatchEvent(new MouseEvent("mousedown", mouseOpts));
		await sleep(20, 80);
		element.dispatchEvent(new MouseEvent("mouseup", mouseOpts));
		element.dispatchEvent(new MouseEvent("click", mouseOpts));
	}
	function normalize(text) {
		return (text || "").replace(/\s+/g, " ").trim().toLowerCase();
	}
	function findNode(text, { exact = false } = {}) {
		if (!text) return null;
		const target = normalize(text);
		const candidates = document.querySelectorAll("div[role=\"button\"], button, a, span, li, [role=\"menuitem\"], [role=\"option\"], h2, h3, label, svg");
		for (const el of candidates) {
			let content = normalize(el.textContent);
			const aria = normalize(el.getAttribute("aria-label"));
			if (!content && aria) content = aria;
			if (!content) continue;
			if (exact ? content === target : content.includes(target)) return el;
		}
		return null;
	}
	async function waitForNode(text, timeoutMs = 15e3, isActive = () => true) {
		const start = Date.now();
		while (Date.now() - start < timeoutMs) {
			if (!isActive()) return null;
			const el = findNode(text);
			if (el) return el;
			await sleep(350, 600);
		}
		return null;
	}
	async function waitForAriaLabel(label, timeoutMs = 5e3, isActive = () => true) {
		const start = Date.now();
		while (Date.now() - start < timeoutMs) {
			if (!isActive()) return null;
			const el = document.querySelector(`[aria-label="${label}"]`);
			if (el) return el;
			await sleep(350, 600);
		}
		return null;
	}
	function getScrollContainer() {
		const main = document.querySelector("main[role=\"main\"]");
		if (main && main.scrollHeight > window.innerHeight) return main;
		return window;
	}
	async function deepScroll() {
		const container = getScrollContainer();
		(container === window ? document.body : container).dispatchEvent(new WheelEvent("wheel", {
			deltaY: 800,
			bubbles: true
		}));
		if (container.scrollTo) container.scrollTo({
			top: container.scrollHeight,
			behavior: "smooth"
		});
		else window.scrollTo({
			top: document.body.scrollHeight,
			behavior: "smooth"
		});
	}
	async function activeWait(durationMs, isActive = () => true) {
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
	function interactDirect(el) {
		if (!el) return;
		el.scrollIntoView({
			behavior: "smooth",
			block: "center"
		});
		setTimeout(() => el.click(), 100);
	}
	var isPatched = false;
	var rateLimitHandler = null;
	function initNetworkGuard(onRateLimit) {
		rateLimitHandler = typeof onRateLimit === "function" ? onRateLimit : null;
		if (isPatched) return;
		const originalFetch = window.fetch;
		isPatched = true;
		window.fetch = async (...args) => {
			const response = await originalFetch(...args);
			if (response.status === 429 && rateLimitHandler) rateLimitHandler(response);
			return response;
		};
	}
	var styles_default$1 = "#ig-tools-cleaner-panel{--ui-font:\"Helvetica Neue\", Helvetica, Arial, sans-serif;--ui-glass:#1c1c20e6;--ui-border:1px solid #ffffff1a;--ui-highlight:#ffffff26;--ios-blue:#2997ff;--ios-green:#30d158;--ios-red:#ff453a;--ios-text:#f5f5f7;--ios-text-muted:#86868b;background:var(--ui-glass);-webkit-backdrop-filter:blur(40px)saturate(180%);backdrop-filter:blur(40px)saturate(180%);border:var(--ui-border);z-index:2147483647;width:340px;font-family:var(--ui-font);color:var(--ios-text);letter-spacing:-.01em;border-radius:20px;font-size:13px;transition:transform .3s cubic-bezier(.175,.885,.32,1.275);position:fixed;top:30px;right:30px;overflow:hidden;box-shadow:0 20px 50px #0006}#ig-tools-cleaner-panel .ui-head{background:#ffffff05;border-bottom:1px solid #ffffff0d;justify-content:space-between;align-items:center;padding:14px 20px;display:flex}#ig-tools-cleaner-panel .ui-title{letter-spacing:-.01em;color:var(--ios-text);font-size:14px;font-weight:600}#ig-tools-cleaner-panel .ui-badge{color:var(--ios-blue);background:#2997ff33;border-radius:5px;margin-left:8px;padding:3px 8px;font-size:10px;font-weight:600}#ig-tools-cleaner-panel .ui-ctrls span{cursor:pointer;width:26px;height:26px;color:var(--ios-text-muted);background:#ffffff14;border-radius:50%;justify-content:center;align-items:center;margin-left:8px;font-size:12px;transition:all .2s;display:inline-flex}#ig-tools-cleaner-panel .ui-ctrls span:hover{color:#fff;background:#fff3}#ig-tools-cleaner-panel .ui-body{padding:20px}#ig-tools-cleaner-panel .ui-grid{grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px;display:grid}#ig-tools-cleaner-panel .ui-card{text-align:center;border:var(--ui-border);background:#ffffff0a;border-radius:14px;padding:14px;box-shadow:0 2px 5px #0000000d}#ig-tools-cleaner-panel .ui-card-val{letter-spacing:-.02em;margin-bottom:2px;font-size:24px;font-weight:600}#ig-tools-cleaner-panel .ui-card-lbl{color:var(--ios-text-muted);text-transform:uppercase;letter-spacing:.05em;font-size:11px;font-weight:500}#ig-tools-cleaner-panel .ui-log-box{color:#a0a0a0;border:var(--ui-border);background:#0003;border-radius:12px;flex-direction:column-reverse;height:100px;margin-bottom:20px;padding:12px;font-family:SF Mono,Menlo,monospace;font-size:11px;display:flex;overflow-y:auto}#ig-tools-cleaner-panel .ui-log-item{border-bottom:1px solid #ffffff08;margin-bottom:5px;padding-bottom:3px}#ig-tools-cleaner-panel .log-info{color:#5ac8fa}#ig-tools-cleaner-panel .log-success{color:var(--ios-green)}#ig-tools-cleaner-panel .log-warn{color:#ffd60a}#ig-tools-cleaner-panel .log-err{color:var(--ios-red)}#ig-tools-cleaner-panel .ui-row{color:#d0d0d0;justify-content:space-between;align-items:center;margin-bottom:14px;font-size:13px;font-weight:500;display:flex}#ig-tools-cleaner-panel select,#ig-tools-cleaner-panel input{text-align:right;width:100px;font-weight:500;font-family:var(--ui-font);border:1px solid #ffffff0d;border-radius:8px;outline:none;padding:6px 12px;transition:all .2s;color:#fff!important;background:#ffffff14!important}#ig-tools-cleaner-panel select:hover,#ig-tools-cleaner-panel input:hover{background:#ffffff26!important}#ig-tools-cleaner-panel option{color:#fff;background:#222}#ig-tools-cleaner-panel button#btn-main{color:#000;cursor:pointer;letter-spacing:-.01em;background:#fff;border:none;border-radius:12px;width:100%;padding:14px;font-size:13px;font-weight:600;transition:all .2s}#ig-tools-cleaner-panel button#btn-main:active{opacity:.9;transform:scale(.97)}#ig-tools-cleaner-panel button#btn-main:hover{box-shadow:0 0 20px #ffffff26}#ig-tools-cleaner-panel button#btn-main.active{color:var(--ios-red);background:#ff453a26;border:1px solid #ff453a66}#ig-tools-cleaner-panel button#btn-main.active:hover{color:#fff;background:#ff453a40;border-color:#0000}#ig-tools-cleaner-panel .ui-log-box::-webkit-scrollbar{width:4px}#ig-tools-cleaner-panel .ui-log-box::-webkit-scrollbar-thumb{background:#ffffff26;border-radius:2px}";
	var PANEL_ID = "ig-tools-cleaner-panel";
	var STYLE_ID$1 = "ig-tools-cleaner-styles";
	function createCleanerUI({ appConfig, state, onToggle, onClose, onResume }) {
		return {
			init() {
				if (document.getElementById(PANEL_ID)) return false;
				injectStyles(STYLE_ID$1, styles_default$1);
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
				item.innerText = `[${new Date().toLocaleTimeString().split(" ")[0]}] ${msg}`;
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
				localStorage.setItem(STORAGE_KEYS.cleanerConfig, JSON.stringify(appConfig));
			}
		};
	}
	var DEFAULTS$1 = {
		profile: "human",
		sessionLimit: 1e3,
		enableSounds: false
	};
	var PROFILES = {
		human: {
			batch: [20, 35],
			delay: [600, 1100],
			cooldown: 4e3,
			variance: .2
		},
		stealth: {
			batch: [10, 20],
			delay: [900, 1800],
			cooldown: 7e3,
			variance: .4
		},
		speed: {
			batch: [40, 60],
			delay: [300, 600],
			cooldown: 2500,
			variance: .1
		},
		machine: {
			batch: [80, 100],
			delay: [150, 300],
			cooldown: 5e3,
			variance: .05
		}
	};
	var RATE_LIMIT_COOLDOWN_MS = 6e5;
	function loadCleanerConfig() {
		try {
			const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.cleanerConfig));
			return parsed && typeof parsed === "object" ? {
				...DEFAULTS$1,
				...parsed
			} : { ...DEFAULTS$1 };
		} catch {
			return { ...DEFAULTS$1 };
		}
	}
	var InteractionCleaner = { start() {
		if (document.getElementById("ig-tools-cleaner-panel")) return;
		const appConfig = loadCleanerConfig();
		const state = {
			isActive: localStorage.getItem(STORAGE_KEYS.cleanerRunning) === "true",
			isMinimized: false,
			lifetimeCount: parseInt(localStorage.getItem(STORAGE_KEYS.cleanerTotal) || "0", 10),
			sessionCount: 0,
			startTime: null,
			consecutiveErrors: 0,
			isPaused: false,
			sortApplied: false
		};
		let cooldownTimer = null;
		const clearCooldownTimer = () => {
			if (cooldownTimer !== null) {
				clearTimeout(cooldownTimer);
				cooldownTimer = null;
			}
		};
		const getActiveProfile = () => PROFILES[appConfig.profile] || PROFILES.human;
		const isActive = () => state.isActive;
		let ui;
		const log = (msg, type = "info") => {
			console.log(`${CONFIG.logPrefix} ${msg}`);
			if (ui) ui.addLog(msg, type);
		};
		const controller = {
			toggle() {
				clearCooldownTimer();
				state.isActive = !state.isActive;
				localStorage.setItem(STORAGE_KEYS.cleanerRunning, String(state.isActive));
				if (state.isActive) {
					ui.setButtonState("STOP PROCESS", true);
					log("Process Started", "success");
					controller.start();
				} else {
					ui.setButtonState("RESUME", false);
					log("Process Paused", "warn");
				}
			},
			async start() {
				try {
					if (!state.startTime) state.startTime = Date.now();
					await sleep(1e3, 2e3);
					await this.enforceSortOrder();
					while (state.isActive) {
						if (state.sessionCount >= appConfig.sessionLimit) {
							log("Session Limit Reached. Stopping.", "success");
							this.toggle();
							break;
						}
						if (!await this.enterSelectMode()) {
							log("Could not enter select mode. Retrying...", "warn");
							await sleep(2e3, 3e3);
							continue;
						}
						const profile = getActiveProfile();
						const batchSize = gaussian(profile.batch[0], profile.batch[1]);
						const items = await this.gatherItems(batchSize);
						if (items.length === 0) {
							log("No more items found. Finished.", "success");
							this.toggle();
							break;
						}
						log(`Selecting ${items.length} items...`, "info");
						for (const item of items) {
							if (!state.isActive) break;
							await realisticClick(item);
							await sleep(profile.delay[0] * .2, profile.delay[1] * .5);
						}
						if (state.isActive) await this.executeDelete(profile, items.length);
						if (state.isActive && Math.random() < .1) {
							const breakTime = gaussian(15e3, 3e4);
							log(`☕ Taking a micro-break (${Math.round(breakTime / 1e3)}s)...`, "info");
							await sleep(breakTime, breakTime);
						}
					}
				} catch (err) {
					log(`Critical Error: ${err.message}`, "err");
					console.error(`${CONFIG.logPrefix}`, err);
					state.isActive = false;
					localStorage.setItem(STORAGE_KEYS.cleanerRunning, "false");
					ui.setButtonState("ERROR (Check Console)", false);
				}
			},
			async enforceSortOrder() {
				if (state.sortApplied) return;
				window.scrollTo(0, 0);
				await sleep(500, 1e3);
				log("🔄 Checking Sort Order...", "info");
				let sortBtn = await waitForNode("Sort & Filter", 8e3, isActive);
				if (!sortBtn) sortBtn = await waitForNode("Sort &", 2e3, isActive);
				if (!sortBtn) {
					log("Sort button missing. Proceeding anyway.", "warn");
					return;
				}
				await realisticClick(sortBtn);
				await sleep(1200, 1800);
				const oldestBtn = await waitForAriaLabel("Oldest to Newest", 5e3, isActive);
				if (!oldestBtn) {
					log("Sort Option not found.", "warn");
					document.body.click();
					return;
				}
				await realisticClick(oldestBtn);
				await sleep(800, 1200);
				const applyBtn = await waitForAriaLabel("Apply", 5e3, isActive);
				if (applyBtn) {
					await realisticClick(applyBtn);
					state.sortApplied = true;
					log("Sort applied: Oldest to Newest", "success");
					log("⏳ Refreshing list...", "info");
					await activeWait(5e3, isActive);
				} else document.body.click();
			},
			async enterSelectMode() {
				if (document.querySelector("input[type=\"checkbox\"], [aria-label=\"Toggle checkbox\"]")) return true;
				log("🔍 Looking for Select button...", "info");
				await activeWait(2e3, isActive);
				const selectBtn = await waitForNode("Select", 3e3, isActive);
				if (selectBtn) {
					await realisticClick(selectBtn);
					const success = await waitForAriaLabel("Toggle checkbox", 4e3, isActive);
					return Boolean(success);
				}
				return false;
			},
			async gatherItems(target) {
				let boxes = [];
				let attempts = 0;
				const maxAttempts = 6;
				while (boxes.length < target && attempts < maxAttempts) {
					if (!state.isActive) break;
					boxes = Array.from(document.querySelectorAll("[aria-label=\"Toggle checkbox\"]"));
					const count = boxes.length;
					log(`Gathering: ${count} / ${target} (Try ${attempts + 1})`, "info");
					if (count >= target) break;
					await deepScroll();
					await sleep(2e3 + attempts * 500, 3e3 + attempts * 500);
					if (document.querySelectorAll("[aria-label=\"Toggle checkbox\"]").length === count) attempts++;
					else attempts = 0;
				}
				return boxes.slice(0, target);
			},
			async executeDelete(profile, count) {
				const actionBtn = Array.from(document.querySelectorAll("span, button")).find((el) => {
					const text = normalize(el.textContent);
					return text.includes("remove") || text.includes("unlike") || text.includes("gefällt mir nicht mehr");
				});
				if (!actionBtn) {
					log("❌ Action button missing!", "err");
					return;
				}
				await sleep(profile.delay[0], profile.delay[1]);
				interactDirect(actionBtn);
				await sleep(800, 1200);
				const confirmBtn = Array.from(document.querySelectorAll("button")).find((btn) => {
					const text = normalize(btn.textContent);
					const tab = btn.getAttribute("tabindex");
					return (text === "unlike" || text === "remove" || text === "delete") && tab === "0";
				});
				if (confirmBtn) {
					interactDirect(confirmBtn);
					if (count > 0) {
						state.sessionCount += count;
						state.lifetimeCount += count;
						localStorage.setItem(STORAGE_KEYS.cleanerTotal, state.lifetimeCount.toString());
						ui.updateStats(state.sessionCount, state.lifetimeCount);
					}
					log("Cooldown active...", "success");
					await sleep(profile.cooldown, profile.cooldown + 2e3);
				} else log("❌ Confirm dialog missing?", "err");
			}
		};
		ui = createCleanerUI({
			appConfig,
			state,
			onToggle: () => controller.toggle(),
			onClose: () => {
				clearCooldownTimer();
				state.isActive = false;
				localStorage.setItem(STORAGE_KEYS.cleanerRunning, "false");
			},
			onResume: () => controller.start()
		});
		initNetworkGuard(() => {
			if (cooldownTimer !== null) return;
			log("🛑 RATE LIMIT DETECTED", "err");
			state.isActive = false;
			localStorage.setItem(STORAGE_KEYS.cleanerRunning, "false");
			ui.setButtonState("Cooling Down...", false);
			cooldownTimer = setTimeout(() => {
				cooldownTimer = null;
				if (!document.getElementById("ig-tools-cleaner-panel")) return;
				log("Resuming...", "success");
				controller.toggle();
			}, RATE_LIMIT_COOLDOWN_MS);
		});
		ui.init();
	} };
	var PAGE_SIZE = 50;
	var SHOW_MANY_BATCH_SIZE = 50;
	var MAX_RETRIES = 3;
	function createRankToken() {
		if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
		return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
			const r = Math.random() * 16 | 0;
			return (ch === "x" ? r : r & 3 | 8).toString(16);
		});
	}
	function buildHeaders(extra = {}) {
		return {
			"x-csrftoken": getCookie("csrftoken"),
			"x-ig-app-id": CONFIG.igAppId,
			"x-asbd-id": CONFIG.igAsbdId,
			"x-requested-with": "XMLHttpRequest",
			...extra
		};
	}
	function getRetryDelayMs(response, attempt) {
		if (response?.status === 429) {
			const retryAfter = response.headers.get("retry-after");
			const seconds = retryAfter ? Number(retryAfter) : NaN;
			if (Number.isFinite(seconds) && seconds > 0) return seconds * 1e3;
			return 15e3 * Math.pow(2, attempt - 1);
		}
		return 2e3 * Math.pow(2, attempt - 1);
	}
	async function fetchPageWithRetry(url, type, onProgress, currentCount) {
		let lastErrorReason = null;
		for (let attempt = 1; attempt <= 4; attempt++) {
			let response;
			try {
				response = await fetch(url, { headers: buildHeaders() });
			} catch (err) {
				lastErrorReason = `Network error while fetching ${type}: ${err.message || err}`;
				if (attempt <= MAX_RETRIES) {
					const delayMs = getRetryDelayMs(null, attempt);
					console.warn(`${CONFIG.logPrefix} ${lastErrorReason}. Retrying in ${Math.round(delayMs / 1e3)}s (${attempt}/${MAX_RETRIES})...`);
					if (onProgress) onProgress(currentCount, `Network error on ${type}, retrying in ${Math.round(delayMs / 1e3)}s (${attempt}/${MAX_RETRIES})...`);
					await sleep$1(delayMs);
					continue;
				}
				return {
					ok: false,
					errorReason: lastErrorReason
				};
			}
			if (response.ok) return {
				ok: true,
				response
			};
			const isRetryable = response.status === 429 || response.status >= 500;
			lastErrorReason = response.status === 429 ? `Rate limited (HTTP 429) while fetching ${type}` : `HTTP ${response.status} while fetching ${type}`;
			if (isRetryable && attempt <= MAX_RETRIES) {
				const delayMs = getRetryDelayMs(response, attempt);
				console.warn(`${CONFIG.logPrefix} ${lastErrorReason}. Retrying in ${Math.round(delayMs / 1e3)}s (${attempt}/${MAX_RETRIES})...`);
				if (onProgress) onProgress(currentCount, `${lastErrorReason}, retrying in ${Math.round(delayMs / 1e3)}s (${attempt}/${MAX_RETRIES})...`);
				await sleep$1(delayMs);
				continue;
			}
			console.error(`${CONFIG.logPrefix} ${lastErrorReason}`);
			return {
				ok: false,
				errorReason: lastErrorReason
			};
		}
		return {
			ok: false,
			errorReason: lastErrorReason || `Failed to fetch ${type}`
		};
	}
	async function fetchList(id, type, onProgress, options = {}) {
		const { order = type === "following" ? "date_followed_latest" : null } = options;
		const rankToken = createRankToken();
		const users = [];
		const seenIds = new Set();
		let maxId = null;
		let rawCount = 0;
		let duplicateCount = 0;
		let truncated = false;
		let errorReason = null;
		while (true) {
			const url = new URL(`https://www.instagram.com/api/v1/friendships/${id}/${type}/`);
			url.searchParams.set("count", PAGE_SIZE.toString());
			url.searchParams.set("rank_token", rankToken);
			if (type === "followers") url.searchParams.set("search_surface", "follow_list_page");
			if (order) url.searchParams.set("order", order);
			if (maxId) url.searchParams.set("max_id", maxId);
			const pageResult = await fetchPageWithRetry(url.toString(), type, onProgress, users.length);
			if (!pageResult.ok) {
				truncated = true;
				errorReason = pageResult.errorReason;
				break;
			}
			let json;
			try {
				json = await pageResult.response.json();
			} catch (err) {
				truncated = true;
				errorReason = `Invalid JSON response for ${type}: ${err.message || err}`;
				console.error(`${CONFIG.logPrefix} ${errorReason}`);
				break;
			}
			if (json.status !== "ok" || !Array.isArray(json.users)) {
				truncated = true;
				errorReason = `Unexpected response structure for ${type}`;
				console.error(`${CONFIG.logPrefix} ${errorReason}:`, json);
				break;
			}
			for (const u of json.users) {
				rawCount++;
				const uid = String(u.id || u.pk || u.pk_id);
				if (seenIds.has(uid)) duplicateCount++;
				else {
					seenIds.add(uid);
					users.push({
						id: uid,
						username: u.username,
						full_name: u.full_name || "",
						profile_pic_url: u.profile_pic_url || "",
						is_private: Boolean(u.is_private),
						is_verified: Boolean(u.is_verified)
					});
				}
			}
			if (onProgress) onProgress(users.length, "");
			if (json.next_max_id) {
				maxId = json.next_max_id;
				await sleep$1(Math.random() * 400 + 400);
			} else break;
		}
		return {
			users,
			truncated,
			errorReason,
			rawCount,
			duplicateCount
		};
	}
	async function fetchFollowingComplete(id, onProgress) {
		const pass1 = await fetchList(id, "following", onProgress, { order: "date_followed_latest" });
		if (pass1.truncated || pass1.duplicateCount === 0) return {
			...pass1,
			passes: 1,
			recoveredBySecondPass: 0
		};
		if (onProgress) onProgress(pass1.users.length, `Detected ${pass1.duplicateCount} duplicates in following list; running verification pass...`);
		await sleep$1(1e3);
		const merged = new Map(pass1.users.map((u) => [u.id, u]));
		const pass2 = await fetchList(id, "following", (count, statusNote) => {
			if (onProgress) onProgress(Math.max(merged.size, count), statusNote || "Verifying following list (reverse order)...");
		}, { order: "date_followed_earliest" });
		let recoveredBySecondPass = 0;
		for (const u of pass2.users) if (!merged.has(u.id)) {
			merged.set(u.id, u);
			recoveredBySecondPass++;
		}
		return {
			users: Array.from(merged.values()),
			truncated: pass1.truncated || pass2.truncated,
			errorReason: pass1.errorReason || pass2.errorReason,
			rawCount: pass1.rawCount + pass2.rawCount,
			duplicateCount: pass1.duplicateCount,
			secondPassDuplicates: pass2.duplicateCount,
			passes: 2,
			recoveredBySecondPass
		};
	}
	async function fetchExpectedCounts(id) {
		try {
			const res = await fetch(`https://www.instagram.com/api/v1/users/${id}/info/`, { headers: buildHeaders() });
			if (!res.ok) return null;
			const user = (await res.json())?.user;
			if (!user) return null;
			const followerCount = Number(user.follower_count);
			const followingCount = Number(user.following_count);
			if (!Number.isFinite(followerCount) || !Number.isFinite(followingCount)) return null;
			return {
				followerCount,
				followingCount
			};
		} catch (err) {
			console.warn(`${CONFIG.logPrefix} Could not fetch expected counts:`, err);
			return null;
		}
	}
	async function checkFriendshipStatuses(userIds, onProgress) {
		const result = new Map();
		const ids = Array.from(new Set(userIds.filter(Boolean).map(String)));
		for (let i = 0; i < ids.length; i += SHOW_MANY_BATCH_SIZE) {
			const batch = ids.slice(i, i + SHOW_MANY_BATCH_SIZE);
			const body = new URLSearchParams({ user_ids: batch.join(",") });
			try {
				const res = await fetch("https://www.instagram.com/api/v1/friendships/show_many/", {
					method: "POST",
					headers: buildHeaders({ "content-type": "application/x-www-form-urlencoded" }),
					body: body.toString()
				});
				if (!res.ok) {
					console.warn(`${CONFIG.logPrefix} show_many check failed with HTTP ${res.status}`);
					break;
				}
				const map = (await res.json())?.friendship_statuses;
				if (map && typeof map === "object") for (const [uid, status] of Object.entries(map)) result.set(String(uid), Boolean(status?.following));
			} catch (err) {
				console.warn(`${CONFIG.logPrefix} show_many check error:`, err);
				break;
			}
			if (onProgress) onProgress(Math.min(i + batch.length, ids.length), ids.length);
			if (i + SHOW_MANY_BATCH_SIZE < ids.length) await sleep$1(Math.random() * 300 + 300);
		}
		return result;
	}
	async function unfollowUser(id) {
		const headers = buildHeaders({ "content-type": "application/x-www-form-urlencoded" });
		try {
			let res = await fetch(`https://www.instagram.com/api/v1/friendships/destroy/${id}/`, {
				method: "POST",
				headers
			});
			if (res.ok) return true;
			res = await fetch(`https://www.instagram.com/web/friendships/${id}/unfollow/`, {
				method: "POST",
				headers
			});
			return res.ok;
		} catch (err) {
			console.error(`${CONFIG.logPrefix} Error unfollowing user ${id}:`, err);
			return false;
		}
	}
	var DEFAULTS = { whitelist: [] };
	function loadRelationsConfig() {
		try {
			const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.relationsConfig));
			if (!parsed || typeof parsed !== "object") return {
				...DEFAULTS,
				whitelist: []
			};
			return {
				...DEFAULTS,
				...parsed,
				whitelist: Array.isArray(parsed.whitelist) ? parsed.whitelist : []
			};
		} catch {
			return {
				...DEFAULTS,
				whitelist: []
			};
		}
	}
	function saveRelationsConfig(config) {
		localStorage.setItem(STORAGE_KEYS.relationsConfig, JSON.stringify(config));
	}
	var styles_default = ":root{--app-font:\"Helvetica Neue\", Helvetica, Arial, sans-serif;--bg-root:#0f0f12;--glass-base:#1e1e23a6;--glass-card:#ffffff08;--glass-card-hover:#ffffff12;--glass-border:#ffffff14;--glass-highlight:#ffffff26;--text-primary:#f5f5f7;--text-secondary:#86868b;--text-tertiary:#58585d;--accent-blue:#2997ff;--accent-lilac:#af52de;--accent-cyan:#5ac8fa;--accent-danger:#ff453a;--accent-success:#30d158;--accent-warning:#ffd60a;--gradient-mesh:radial-gradient(circle at 0% 0%, #2997ff14, transparent 40%), radial-gradient(circle at 100% 100%, #af52de14, transparent 40%)}*{box-sizing:border-box;-webkit-font-smoothing:antialiased}body{background-color:var(--bg-root);background-image:var(--gradient-mesh);color:var(--text-primary);font-family:var(--app-font);letter-spacing:-.01em;height:100vh;margin:0;display:flex;overflow:hidden}.sidebar{-webkit-backdrop-filter:blur(40px)saturate(180%);backdrop-filter:blur(40px)saturate(180%);border-right:1px solid var(--glass-border);z-index:20;background:#141418bf;flex-direction:column;width:320px;padding:48px 24px;display:flex;box-shadow:5px 0 30px #0000001a}.logo{margin-bottom:40px;padding-left:14px}.logo-main{background:linear-gradient(90deg,#f5f5f7,#cfcfd1);-webkit-text-fill-color:transparent;letter-spacing:-.03em;-webkit-background-clip:text;margin-bottom:4px;font-size:28px;font-weight:800;line-height:1.1}.logo-sub{color:var(--text-secondary);letter-spacing:.01em;font-size:14px;font-weight:500}.scan-totals{border:1px solid var(--glass-border);color:var(--text-secondary);background:#ffffff08;border-radius:12px;flex-direction:column;gap:6px;margin:0 0 18px;padding:12px 14px;font-size:13px;display:flex}.scan-totals-row{justify-content:space-between;align-items:center;display:flex}.scan-totals-row strong{color:var(--text-primary);font-variant-numeric:tabular-nums;font-weight:600}.menu-item{cursor:pointer;color:var(--text-secondary);border-radius:12px;justify-content:space-between;align-items:center;margin-bottom:6px;padding:16px 18px;font-size:15px;font-weight:400;transition:all .25s cubic-bezier(.2,.8,.2,1);display:flex}.menu-item:hover{color:var(--text-primary);background:#ffffff0a}.menu-item.active{color:var(--text-primary);background:#ffffff14;font-weight:600;box-shadow:inset 0 1px #ffffff0d}.count-badge{color:var(--text-secondary);background:#ffffff1a;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:500;transition:all .2s}.menu-item.active .count-badge{background:var(--text-primary);color:#000;font-weight:700}.btn{background:var(--text-primary);color:#000;cursor:pointer;text-align:center;letter-spacing:-.01em;border:none;border-radius:12px;padding:14px;font-size:14px;font-weight:600;transition:all .2s}.btn:active{opacity:.9;transform:scale(.98)}.btn:hover{box-shadow:0 4px 12px #ffffff26}.btn-danger{color:var(--accent-danger);box-shadow:none;background:#ff453a26;border:1px solid #ff453a4d}.btn-danger:hover{border-color:var(--accent-danger);color:#fff;background:#ff453a40}.main-content{scroll-behavior:smooth;flex:1;position:relative;overflow-y:auto}.header-bar{-webkit-backdrop-filter:blur(25px);backdrop-filter:blur(25px);border-bottom:1px solid var(--glass-border);z-index:10;background:#0f0f1299;justify-content:space-between;align-items:center;padding:28px 48px;display:flex;position:sticky;top:0}h3{letter-spacing:-.02em;color:var(--text-primary);margin:0;font-size:26px;font-weight:600}.scan-warning{color:var(--accent-warning);background:#ffd60a1f;border:1px solid #ffd60a59;border-radius:14px;margin:24px 48px 0;padding:16px 20px;font-size:14px;line-height:1.5}.scan-warning strong{color:#ffe24a;margin-bottom:4px;display:block}.grid-layout{grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:28px;padding:48px;display:grid}.user-card{background:var(--glass-card);border:1px solid var(--glass-border);text-align:center;border-radius:20px;padding:28px;transition:all .3s cubic-bezier(.25,.8,.25,1);position:relative;box-shadow:0 4px 6px #00000005}.user-card:hover{background:var(--glass-card-hover);border-color:var(--glass-highlight);transform:translateY(-4px);box-shadow:0 15px 35px #0000001a}.user-card.wl{background:#30d1580a;border-color:#30d15859}.user-card.active{background:#2997ff14;border-color:#2997ff66;box-shadow:0 0 0 1px #2997ff33}.avatar{object-fit:cover;border:1px solid #ffffff0d;border-radius:50%;width:84px;height:84px;margin-bottom:18px}.avatar-placeholder{width:84px;height:84px;color:var(--text-secondary);text-transform:uppercase;background:#ffffff14;border:1px solid #ffffff14;border-radius:50%;justify-content:center;align-items:center;margin:0 auto 18px;font-size:32px;font-weight:700;display:flex}.avatar.status-danger{box-shadow:0 0 0 3px var(--accent-danger)}.avatar.status-success{box-shadow:0 0 0 3px var(--accent-success)}.action-btn{cursor:pointer;font-size:12px;font-weight:600;font-family:var(--app-font);border:none;border-radius:100px;margin:0 6px;padding:8px 18px;transition:all .2s}.btn-select{color:var(--text-primary);background:#ffffff14;border:1px solid #0000}.btn-select:hover:not(:disabled){background:#ffffff26}.btn-select:disabled{opacity:.35;cursor:not-allowed}.btn-whitelist{color:var(--text-secondary);background:0 0;border:1px solid #ffffff0d}.btn-whitelist:hover{border-color:var(--text-secondary);color:var(--text-primary)}.overlay-center{z-index:5;flex-direction:column;justify-content:center;align-items:center;width:100%;height:100%;display:flex;position:absolute;top:0;left:0}::-webkit-scrollbar{width:8px}::-webkit-scrollbar-track{background:0 0}::-webkit-scrollbar-thumb{background:#ffffff26;border-radius:4px}::-webkit-scrollbar-thumb:hover{background:#ffffff40}";
	var STYLE_ID = "ig-tools-relations-styles";
	var COUNT_GAP_WARNING_THRESHOLD = 2;
	function applySelectButtonStyle(btn, selected) {
		if (!btn) return;
		if (selected) {
			btn.style.background = "var(--accent-blue)";
			btn.style.color = "#fff";
			btn.style.borderColor = "transparent";
			btn.innerText = "Selected";
		} else {
			btn.style.background = "rgba(255,255,255,0.08)";
			btn.style.color = "var(--text-primary)";
			btn.style.borderColor = "transparent";
			btn.innerText = "Select";
		}
	}
	function formatTotalLabel(fetched, expected) {
		if (Number.isFinite(expected)) return `${fetched} / ${expected}`;
		return String(fetched);
	}
	var RelationManager = { start() {
		document.title = `${CONFIG.appName} — Relation Manager`;
		injectStyles(STYLE_ID, styles_default);
		const appConfig = loadRelationsConfig();
		({
			state: {
				following: [],
				followers: [],
				nonFollowers: [],
				mutuals: [],
				expectedCounts: null,
				selection: new Set(),
				isScanning: false
			},
			currentList: [],
			init() {
				document.body.innerHTML = `
          <div class="sidebar">
            <div class="logo">
              <div class="logo-main">${CONFIG.appName}</div>
              <div class="logo-sub">Relation Manager</div>
            </div>
            <div class="scan-totals" id="scan-totals" style="display:none">
              <div class="scan-totals-row"><span>Following</span><strong id="total-following">0</strong></div>
              <div class="scan-totals-row"><span>Followers</span><strong id="total-followers">0</strong></div>
            </div>
            <div class="menu-item active" id="nav-scan"><span>Overview</span></div>
            <div style="height:1px; background:var(--glass-border); margin:24px 0;"></div>
            <div class="menu-item" id="nav-non"><span>Non-Followers</span> <span class="count-badge" id="badge-non">0</span></div>
            <div class="menu-item" id="nav-mut"><span>Mutuals</span> <span class="count-badge" id="badge-mut">0</span></div>
            <div class="menu-item" id="nav-wl"><span>Whitelist</span> <span class="count-badge" id="badge-wl">${appConfig.whitelist.length}</span></div>
            <div style="margin-top:auto">
              <div style="font-size:14px; color:var(--text-secondary); margin-bottom:14px; font-weight:500; text-align:center"><span id="lbl-selected">0</span> selected</div>
              <button id="btn-execute" class="btn btn-danger" style="width:100%; opacity:0.5; cursor:not-allowed; margin-bottom:12px">Unfollow Selected</button>
              <button id="btn-exit" class="btn" style="width:100%; background:rgba(255,255,255,0.05); color:var(--text-secondary)">Exit Dashboard</button>
            </div>
          </div>
          <div class="main-content">
            <div class="header-bar">
              <h3>Relation Manager</h3>
              <button class="btn" id="btn-toggle-all" style="padding:10px 20px; background:rgba(255,255,255,0.08); color:var(--text-primary); font-size:13px">Select All</button>
            </div>
            <div id="scan-warning-container"></div>
            <div id="grid-container" class="grid-layout">
              <div class="overlay-center">
                <h2 style="margin-bottom:16px; font-weight:700; color:var(--text-primary); font-size:32px; letter-spacing:-0.03em;">Ready to Analyze?</h2>
                <p style="color:var(--text-secondary); margin-bottom:36px; font-weight:300; font-size:18px">We will secure-fetch your complete relationship graph.</p>
                <button class="btn" id="btn-init-scan" style="padding:16px 36px; font-size:16px; background:linear-gradient(135deg, #e0e0e0, #ffffff); color:#000; box-shadow:0 10px 30px rgba(255,255,255,0.1)">Start Scan</button>
              </div>
            </div>
          </div>
        `;
				this.bindEvents();
			},
			bindEvents() {
				document.getElementById("btn-init-scan").onclick = () => this.performScan();
				document.getElementById("nav-scan").onclick = () => this.performScan();
				document.getElementById("btn-execute").onclick = () => this.executeBatch();
				document.getElementById("btn-toggle-all").onclick = () => this.toggleSelection();
				document.getElementById("btn-exit").onclick = () => {
					window.location.href = "/";
				};
				[
					"non",
					"mut",
					"wl"
				].forEach((key) => {
					document.getElementById(`nav-${key}`).onclick = () => this.switchView(key);
				});
			},
			updateTotalsUI() {
				const box = document.getElementById("scan-totals");
				if (!box) return;
				box.style.display = "flex";
				document.getElementById("total-following").innerText = formatTotalLabel(this.state.following.length, this.state.expectedCounts?.followingCount);
				document.getElementById("total-followers").innerText = formatTotalLabel(this.state.followers.length, this.state.expectedCounts?.followerCount);
			},
			renderWarningBanner(followingResult, followersResult, expectedCounts, recoveredFromShowMany) {
				const container = document.getElementById("scan-warning-container");
				if (!container) return;
				const warnings = [];
				if (followingResult.truncated) warnings.push(`Following list is incomplete (${followingResult.users.length} fetched): ${followingResult.errorReason || "Unknown error"}.`);
				if (followersResult.truncated) warnings.push(`Followers list is incomplete (${followersResult.users.length} fetched): ${followersResult.errorReason || "Unknown error"}.`);
				const totalDuplicates = followingResult.duplicateCount || 0;
				if (totalDuplicates > 0) {
					const recoveryNote = followingResult.recoveredBySecondPass > 0 ? ` Reverse-order pass recovered ${followingResult.recoveredBySecondPass} additional account(s).` : "";
					warnings.push(`Following pagination returned ${totalDuplicates} duplicate entr${totalDuplicates === 1 ? "y" : "ies"} across pages (Instagram may have re-ranked offsets).${recoveryNote}`);
				}
				if (followersResult.duplicateCount > 0) warnings.push(`Followers pagination returned ${followersResult.duplicateCount} duplicate entr${followersResult.duplicateCount === 1 ? "y" : "ies"}.`);
				if (recoveredFromShowMany > 0) warnings.push(`Cross-check (show_many) recovered ${recoveredFromShowMany} mutual account(s) that following pagination skipped.`);
				if (expectedCounts) {
					const followingGap = expectedCounts.followingCount - this.state.following.length;
					if (followingGap > COUNT_GAP_WARNING_THRESHOLD) warnings.push(`Fetched ${this.state.following.length} of ${expectedCounts.followingCount} expected following (${followingGap} missing).`);
					const followerGap = expectedCounts.followerCount - this.state.followers.length;
					if (followerGap > COUNT_GAP_WARNING_THRESHOLD) warnings.push(`Fetched ${this.state.followers.length} of ${expectedCounts.followerCount} expected followers (${followerGap} missing).`);
				}
				if (warnings.length === 0) {
					container.innerHTML = "";
					return;
				}
				const isCritical = followingResult.truncated || followersResult.truncated || expectedCounts && expectedCounts.followingCount - this.state.following.length > COUNT_GAP_WARNING_THRESHOLD;
				container.innerHTML = `
          <div class="scan-warning">
            <strong>${isCritical ? "Warning: Incomplete Scan Detected" : "Scan Notice"}</strong>
            ${warnings.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}
            ${isCritical ? `<div style="margin-top:6px; opacity:0.9;">Do not treat these results as true non-followers until a complete scan succeeds.</div>` : ""}
          </div>
        `;
			},
			async performScan() {
				if (this.state.isScanning) return;
				const uid = getCookie("ds_user_id");
				if (!uid) {
					alert("Login required");
					return;
				}
				this.state.isScanning = true;
				const warningContainer = document.getElementById("scan-warning-container");
				if (warningContainer) warningContainer.innerHTML = "";
				const grid = document.getElementById("grid-container");
				grid.innerHTML = `
          <div class="overlay-center">
            <h3 style="color:var(--text-primary); margin-bottom:8px; font-size:24px">Scanning Relations...</h3>
            <p style="color:var(--text-secondary); font-size:15px">Fetched: <span id="progress-val" style="color:var(--accent-blue); font-variant-numeric:tabular-nums;">0 following, 0 followers</span></p>
            <p id="progress-status" style="color:var(--accent-warning); font-size:13px; min-height:20px; margin-top:4px;"></p>
          </div>
        `;
				const progress = {
					following: 0,
					followers: 0
				};
				const updateProgressUI = (statusText = "") => {
					const valEl = document.getElementById("progress-val");
					if (valEl) valEl.innerText = `${formatTotalLabel(progress.following, this.state.expectedCounts?.followingCount)} following, ${formatTotalLabel(progress.followers, this.state.expectedCounts?.followerCount)} followers`;
					const statusEl = document.getElementById("progress-status");
					if (statusEl) statusEl.innerText = statusText;
				};
				try {
					updateProgressUI("Checking profile totals...");
					const expectedCounts = await fetchExpectedCounts(uid);
					this.state.expectedCounts = expectedCounts;
					updateProgressUI("Fetching following list...");
					const followingResult = await fetchFollowingComplete(uid, (count, statusNote) => {
						progress.following = count;
						updateProgressUI(statusNote || "Fetching following list...");
					});
					updateProgressUI("Pausing briefly before fetching followers...");
					await sleep$1(1e3);
					updateProgressUI("Fetching followers list...");
					const followersResult = await fetchList(uid, "followers", (count, statusNote) => {
						progress.followers = count;
						updateProgressUI(statusNote || "Fetching followers list...");
					});
					const followingMap = new Map(followingResult.users.map((u) => [u.id, u]));
					const followerSet = new Set(followersResult.users.map((u) => u.id));
					let recoveredFromShowMany = 0;
					if (followingResult.duplicateCount > 0 || followingResult.truncated || expectedCounts && followingMap.size < expectedCounts.followingCount) {
						const candidateFollowers = followersResult.users.filter((u) => !followingMap.has(u.id));
						if (candidateFollowers.length > 0) {
							updateProgressUI(`Cross-checking ${candidateFollowers.length} follower statuses...`);
							const statuses = await checkFriendshipStatuses(candidateFollowers.map((u) => u.id), (done, total) => {
								updateProgressUI(`Cross-checking follower statuses (${done}/${total})...`);
							});
							for (const u of candidateFollowers) if (statuses.get(u.id) === true) {
								followingMap.set(u.id, u);
								recoveredFromShowMany++;
							}
						}
					}
					this.state.following = Array.from(followingMap.values());
					this.state.followers = followersResult.users;
					this.state.nonFollowers = this.state.following.filter((u) => !followerSet.has(u.id));
					this.state.mutuals = this.state.following.filter((u) => followerSet.has(u.id));
					this.updateTotalsUI();
					document.getElementById("badge-non").innerText = this.state.nonFollowers.length;
					document.getElementById("badge-mut").innerText = this.state.mutuals.length;
					document.getElementById("badge-wl").innerText = appConfig.whitelist.length;
					this.renderWarningBanner(followingResult, followersResult, expectedCounts, recoveredFromShowMany);
					this.switchView("non");
				} finally {
					this.state.isScanning = false;
				}
			},
			switchView(type) {
				document.querySelectorAll(".menu-item").forEach((el) => el.classList.remove("active"));
				const navItem = document.getElementById(`nav-${type}`);
				if (navItem) navItem.classList.add("active");
				let list = [];
				if (type === "non") list = this.state.nonFollowers;
				if (type === "mut") list = this.state.mutuals;
				if (type === "wl") {
					const combined = new Map();
					for (const u of [...this.state.following, ...this.state.followers]) if (!combined.has(u.username)) combined.set(u.username, u);
					list = appConfig.whitelist.map((username) => {
						if (combined.has(username)) return combined.get(username);
						return {
							id: `wl:${username}`,
							username,
							full_name: "Not in current scan",
							profile_pic_url: "",
							isPlaceholder: true
						};
					});
				}
				this.currentList = list;
				this.state.selection.clear();
				this.renderGrid();
			},
			getSelectableUsers() {
				return this.currentList.filter((u) => !u.isPlaceholder && !appConfig.whitelist.includes(u.username));
			},
			renderGrid() {
				const grid = document.getElementById("grid-container");
				grid.innerHTML = "";
				this.updateControls();
				if (this.currentList.length === 0) {
					grid.innerHTML = `<div class="overlay-center"><p style="color:var(--text-secondary); font-size:16px">No users found in this category.</p></div>`;
					return;
				}
				const nonFollowerIds = new Set(this.state.nonFollowers.map((u) => u.id));
				this.currentList.forEach((u) => {
					const isWl = appConfig.whitelist.includes(u.username);
					const card = document.createElement("div");
					card.className = `user-card${isWl ? " wl" : ""}`;
					card.dataset.userId = u.id;
					const safeUsername = escapeHtml(u.username);
					const safeFullName = escapeHtml(u.full_name || "");
					const avatarClass = u.isPlaceholder ? "" : nonFollowerIds.has(u.id) ? "status-danger" : "status-success";
					card.innerHTML = `
            ${u.profile_pic_url ? `<img src="${escapeHtml(u.profile_pic_url)}" class="avatar ${avatarClass}" alt="${safeUsername}">` : `<div class="avatar-placeholder">${escapeHtml((u.username || "?").charAt(0))}</div>`}
            <div style="font-weight:700; font-size:16px; margin-bottom:4px; color:var(--text-primary)">${safeUsername}</div>
            <div style="font-size:13px; color:var(--text-secondary); margin-bottom:20px; height:18px; overflow:hidden; white-space:nowrap; text-overflow:ellipsis">${safeFullName}</div>
            <div style="display:flex; justify-content:center; gap:8px">
              <button class="action-btn btn-select"${u.isPlaceholder ? " disabled" : ""}>Select</button>
              <button class="action-btn btn-whitelist" style="color:${isWl ? "var(--accent-success)" : "var(--text-secondary)"}">${isWl ? "Safe" : "Whitelist"}</button>
            </div>
          `;
					const btnSel = card.querySelector(".btn-select");
					const btnWl = card.querySelector(".btn-whitelist");
					if (!u.isPlaceholder) btnSel.onclick = () => {
						if (this.state.selection.has(u)) {
							this.state.selection.delete(u);
							card.classList.remove("active");
							applySelectButtonStyle(btnSel, false);
						} else {
							this.state.selection.add(u);
							card.classList.add("active");
							applySelectButtonStyle(btnSel, true);
						}
						this.updateControls();
					};
					btnWl.onclick = () => {
						if (appConfig.whitelist.includes(u.username)) {
							appConfig.whitelist = appConfig.whitelist.filter((name) => name !== u.username);
							btnWl.innerText = "Whitelist";
							btnWl.style.color = "var(--text-secondary)";
							card.classList.remove("wl");
						} else {
							appConfig.whitelist.push(u.username);
							btnWl.innerText = "Safe";
							btnWl.style.color = "var(--accent-success)";
							card.classList.add("wl");
							if (this.state.selection.has(u)) {
								this.state.selection.delete(u);
								card.classList.remove("active");
								applySelectButtonStyle(btnSel, false);
							}
						}
						saveRelationsConfig(appConfig);
						document.getElementById("badge-wl").innerText = appConfig.whitelist.length;
						this.updateControls();
					};
					grid.appendChild(card);
				});
			},
			toggleSelection() {
				const selectable = this.getSelectableUsers();
				const allSelected = selectable.length > 0 && selectable.every((u) => this.state.selection.has(u));
				this.state.selection.clear();
				const selectableIds = new Set(selectable.map((u) => u.id));
				const cards = document.querySelectorAll(".user-card");
				if (!allSelected) {
					selectable.forEach((u) => this.state.selection.add(u));
					cards.forEach((card) => {
						const btn = card.querySelector(".btn-select");
						if (!card.classList.contains("wl") && selectableIds.has(card.dataset.userId)) {
							card.classList.add("active");
							applySelectButtonStyle(btn, true);
						} else {
							card.classList.remove("active");
							applySelectButtonStyle(btn, false);
						}
					});
				} else cards.forEach((card) => {
					card.classList.remove("active");
					applySelectButtonStyle(card.querySelector(".btn-select"), false);
				});
				this.updateControls();
			},
			updateControls() {
				const count = this.state.selection.size;
				const lbl = document.getElementById("lbl-selected");
				if (lbl) lbl.innerText = count;
				const btnExec = document.getElementById("btn-execute");
				if (btnExec) {
					btnExec.style.opacity = count > 0 ? "1" : "0.5";
					btnExec.style.cursor = count > 0 ? "pointer" : "not-allowed";
					btnExec.innerText = "Unfollow Selected";
				}
				const btnToggleAll = document.getElementById("btn-toggle-all");
				if (btnToggleAll) {
					const selectable = this.getSelectableUsers();
					btnToggleAll.innerText = selectable.length > 0 && selectable.every((u) => this.state.selection.has(u)) ? "Deselect All" : "Select All";
				}
			},
			async executeBatch() {
				const targets = Array.from(this.state.selection).filter((u) => !u.isPlaceholder);
				if (targets.length === 0) return;
				if (!confirm(`Unfollow ${targets.length} users?`)) return;
				const btn = document.getElementById("btn-execute");
				for (let i = 0; i < targets.length; i++) {
					const u = targets[i];
					btn.innerText = `... ${i + 1}/${targets.length}`;
					if (await unfollowUser(u.id)) this.state.selection.delete(u);
					await sleep$1(Math.random() * 2e3 + 2e3);
				}
				btn.innerText = "Done";
				alert("Batch operation completed");
				this.performScan();
			}
		}).init();
	} };
	function isOnCleanerRoute() {
		return CONFIG.cleanerRoutes.some((route) => window.location.pathname.startsWith(route));
	}
	var MasterUI = {
		init() {
			if (window.location.pathname === CONFIG.virtualRoute) return;
			const btn = document.createElement("div");
			Object.assign(btn.style, {
				position: "fixed",
				bottom: "24px",
				right: "24px",
				width: "auto",
				height: "48px",
				borderRadius: "24px",
				padding: "0 24px",
				background: "rgba(255, 255, 255, 0.08)",
				backdropFilter: "blur(30px) saturate(180%)",
				webkitBackdropFilter: "blur(30px) saturate(180%)",
				boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
				border: "1px solid rgba(255,255,255,0.1)",
				cursor: "pointer",
				zIndex: "999999",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				fontSize: "15px",
				color: "#fff",
				fontWeight: "600",
				letterSpacing: "-0.01em",
				transition: "all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)"
			});
			btn.textContent = CONFIG.appName;
			btn.title = CONFIG.appName;
			btn.onmouseover = () => {
				btn.style.transform = "scale(1.04) translateY(-2px)";
				btn.style.background = "rgba(255,255,255,0.12)";
			};
			btn.onmouseout = () => {
				btn.style.transform = "scale(1) translateY(0)";
				btn.style.background = "rgba(255, 255, 255, 0.08)";
			};
			btn.onclick = () => this.showDashboard();
			document.body.appendChild(btn);
			if ((localStorage.getItem(STORAGE_KEYS.cleanerRunning) === "true" || sessionStorage.getItem(STORAGE_KEYS.cleanerForceOpen) === "true") && isOnCleanerRoute()) {
				sessionStorage.removeItem(STORAGE_KEYS.cleanerForceOpen);
				InteractionCleaner.start();
			}
		},
		showDashboard() {
			if (document.getElementById("ig-tools-dashboard")) return;
			const overlay = document.createElement("div");
			overlay.id = "ig-tools-dashboard";
			Object.assign(overlay.style, {
				position: "fixed",
				top: "0",
				left: "0",
				width: "100%",
				height: "100%",
				background: "rgba(5, 5, 8, 0.6)",
				backdropFilter: "blur(50px) saturate(150%)",
				webkitBackdropFilter: "blur(50px) saturate(150%)",
				zIndex: "1000000",
				display: "flex",
				justifyContent: "center",
				alignItems: "center",
				opacity: "0",
				transition: "opacity 0.4s ease"
			});
			const cardStyle = `
      background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08);
      border-radius: 24px; padding: 40px; width: 240px; text-align: center;
      cursor: pointer; transition: all 0.4s cubic-bezier(0.25, 0.8, 0.25, 1);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      box-shadow: 0 10px 40px rgba(0,0,0,0.1);
    `;
			overlay.innerHTML = `
      <div style="text-align:center; color:#fff; font-family:'Helvetica Neue', Helvetica, sans-serif">
        <h1 style="margin-bottom:50px; font-weight:700; font-size:32px; letter-spacing:-0.03em; background:linear-gradient(135deg, #fff, #888); -webkit-background-clip:text; -webkit-text-fill-color:transparent; line-height:1.4; padding-bottom:10px;">${CONFIG.appName}</h1>
        <div style="display:flex; gap:30px; flex-wrap:wrap; justify-content:center">
          <div id="card-rel" style="${cardStyle}">
            <div style="font-size:36px; margin-bottom:20px; background:linear-gradient(135deg, #2997FF, #007AFF); width:72px; height:72px; border-radius:20px; display:flex; align-items:center; justify-content:center; box-shadow:0 12px 30px rgba(41,151,255,0.3)">👥</div>
            <h3 style="margin:0; font-size:17px; font-weight:600; color:#F5F5F7">Relations</h3>
            <p style="color:#86868B; font-size:14px; margin-top:8px; line-height:1.4">Follower Analysis</p>
          </div>
          <div id="card-clean" style="${cardStyle}">
            <div style="font-size:36px; margin-bottom:20px; background:linear-gradient(135deg, #FF453A, #FF3B30); width:72px; height:72px; border-radius:20px; display:flex; align-items:center; justify-content:center; box-shadow:0 12px 30px rgba(255,69,58,0.3)">🗑️</div>
            <h3 style="margin:0; font-size:17px; font-weight:600; color:#F5F5F7">Cleaner</h3>
            <p style="color:#86868B; font-size:14px; margin-top:8px; line-height:1.4">Bulk Interaction Removal</p>
          </div>
        </div>
        <div style="margin-top:40px; color:rgba(255,255,255,0.3); font-size:14px; cursor:pointer; font-weight:400; letter-spacing:0.02em" id="close-dash">Close Menu</div>
      </div>
    `;
			document.body.appendChild(overlay);
			requestAnimationFrame(() => {
				overlay.style.opacity = "1";
			});
			const hover = (event, on) => {
				event.currentTarget.style.transform = on ? "translateY(-8px)" : "translateY(0)";
				event.currentTarget.style.background = on ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.05)";
			};
			const rel = document.getElementById("card-rel");
			rel.onmouseenter = (e) => hover(e, true);
			rel.onmouseleave = (e) => hover(e, false);
			rel.onclick = () => {
				overlay.style.opacity = "0";
				setTimeout(() => {
					overlay.remove();
					if (window.location.pathname !== CONFIG.virtualRoute) history.pushState({}, "", CONFIG.virtualRoute);
					RelationManager.start();
				}, 300);
			};
			const clean = document.getElementById("card-clean");
			clean.onmouseenter = (e) => hover(e, true);
			clean.onmouseleave = (e) => hover(e, false);
			clean.onclick = () => {
				if (isOnCleanerRoute()) {
					overlay.style.opacity = "0";
					setTimeout(() => {
						overlay.remove();
						InteractionCleaner.start();
					}, 300);
				} else if (confirm("This tool requires the 'Your Activity' page. Redirect now?")) {
					sessionStorage.setItem(STORAGE_KEYS.cleanerForceOpen, "true");
					window.location.href = "https://www.instagram.com/your_activity/interactions/likes";
				}
			};
			document.getElementById("close-dash").onclick = () => {
				overlay.style.opacity = "0";
				setTimeout(() => overlay.remove(), 400);
			};
		}
	};
	if (window.location.pathname === CONFIG.virtualRoute) RelationManager.start();
	else if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", () => MasterUI.init());
	else MasterUI.init();
})();
