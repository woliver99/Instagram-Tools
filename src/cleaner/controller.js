import { CONFIG, STORAGE_KEYS } from "../shared/utils.js";
import {
  activeWait,
  deepScroll,
  interactDirect,
  normalize,
  waitForAriaLabel,
  waitForNode,
} from "./dom.js";
import { gaussian, realisticClick, sleep } from "./humanizer.js";
import { initNetworkGuard } from "./networkGuard.js";
import { createCleanerUI } from "./ui.js";

const DEFAULTS = {
  profile: "human",
  sessionLimit: 1000,
  enableSounds: false,
};

const PROFILES = {
  human: {
    batch: [20, 35],
    delay: [600, 1100],
    cooldown: 4000,
    variance: 0.2,
  },
  stealth: {
    batch: [10, 20],
    delay: [900, 1800],
    cooldown: 7000,
    variance: 0.4,
  },
  speed: {
    batch: [40, 60],
    delay: [300, 600],
    cooldown: 2500,
    variance: 0.1,
  },
  machine: {
    batch: [80, 100],
    delay: [150, 300],
    cooldown: 5000,
    variance: 0.05,
  },
};

const RATE_LIMIT_COOLDOWN_MS = 600000;

function loadCleanerConfig() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.cleanerConfig));
    return parsed && typeof parsed === "object"
      ? { ...DEFAULTS, ...parsed }
      : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export const InteractionCleaner = {
  start() {
    if (document.getElementById("ig-tools-cleaner-panel")) return;

    const appConfig = loadCleanerConfig();
    const state = {
      isActive: localStorage.getItem(STORAGE_KEYS.cleanerRunning) === "true",
      isMinimized: false,
      lifetimeCount: parseInt(
        localStorage.getItem(STORAGE_KEYS.cleanerTotal) || "0",
        10,
      ),
      sessionCount: 0,
      startTime: null,
      consecutiveErrors: 0,
      isPaused: false,
      sortApplied: false,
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
        localStorage.setItem(
          STORAGE_KEYS.cleanerRunning,
          String(state.isActive),
        );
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
          await sleep(1000, 2000);
          await this.enforceSortOrder();

          while (state.isActive) {
            if (state.sessionCount >= appConfig.sessionLimit) {
              log("Session Limit Reached. Stopping.", "success");
              this.toggle();
              break;
            }
            if (!(await this.enterSelectMode())) {
              log("Could not enter select mode. Retrying...", "warn");
              await sleep(2000, 3000);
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
              await sleep(profile.delay[0] * 0.2, profile.delay[1] * 0.5);
            }

            if (state.isActive) {
              await this.executeDelete(profile, items.length);
            }

            if (state.isActive && Math.random() < 0.1) {
              const breakTime = gaussian(15000, 30000);
              log(
                `☕ Taking a micro-break (${Math.round(breakTime / 1000)}s)...`,
                "info",
              );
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
        await sleep(500, 1000);
        log("🔄 Checking Sort Order...", "info");

        let sortBtn = await waitForNode("Sort & Filter", 8000, isActive);
        if (!sortBtn) sortBtn = await waitForNode("Sort &", 2000, isActive);
        if (!sortBtn) {
          log("Sort button missing. Proceeding anyway.", "warn");
          return;
        }

        await realisticClick(sortBtn);
        await sleep(1200, 1800);

        const oldestBtn = await waitForAriaLabel(
          "Oldest to Newest",
          5000,
          isActive,
        );
        if (!oldestBtn) {
          log("Sort Option not found.", "warn");
          document.body.click();
          return;
        }

        await realisticClick(oldestBtn);
        await sleep(800, 1200);

        const applyBtn = await waitForAriaLabel("Apply", 5000, isActive);
        if (applyBtn) {
          await realisticClick(applyBtn);
          state.sortApplied = true;
          log("Sort applied: Oldest to Newest", "success");
          log("⏳ Refreshing list...", "info");
          await activeWait(5000, isActive);
        } else {
          document.body.click();
        }
      },

      async enterSelectMode() {
        if (
          document.querySelector(
            'input[type="checkbox"], [aria-label="Toggle checkbox"]',
          )
        ) {
          return true;
        }
        log("🔍 Looking for Select button...", "info");
        await activeWait(2000, isActive);
        const selectBtn = await waitForNode("Select", 3000, isActive);
        if (selectBtn) {
          await realisticClick(selectBtn);
          const success = await waitForAriaLabel(
            "Toggle checkbox",
            4000,
            isActive,
          );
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
          boxes = Array.from(
            document.querySelectorAll('[aria-label="Toggle checkbox"]'),
          );
          const count = boxes.length;
          log(`Gathering: ${count} / ${target} (Try ${attempts + 1})`, "info");
          if (count >= target) break;

          await deepScroll();
          await sleep(2000 + attempts * 500, 3000 + attempts * 500);

          const newCount = document.querySelectorAll(
            '[aria-label="Toggle checkbox"]',
          ).length;
          if (newCount === count) attempts++;
          else attempts = 0;
        }

        return boxes.slice(0, target);
      },

      async executeDelete(profile, count) {
        const actionBtn = Array.from(
          document.querySelectorAll("span, button"),
        ).find((el) => {
          const text = normalize(el.textContent);
          return (
            text.includes("remove") ||
            text.includes("unlike") ||
            text.includes("gefällt mir nicht mehr")
          );
        });

        if (!actionBtn) {
          log("❌ Action button missing!", "err");
          return;
        }

        await sleep(profile.delay[0], profile.delay[1]);
        interactDirect(actionBtn);
        await sleep(800, 1200);

        const confirmBtn = Array.from(document.querySelectorAll("button")).find(
          (btn) => {
            const text = normalize(btn.textContent);
            const tab = btn.getAttribute("tabindex");
            return (
              (text === "unlike" || text === "remove" || text === "delete") &&
              tab === "0"
            );
          },
        );

        if (confirmBtn) {
          interactDirect(confirmBtn);
          if (count > 0) {
            state.sessionCount += count;
            state.lifetimeCount += count;
            localStorage.setItem(
              STORAGE_KEYS.cleanerTotal,
              state.lifetimeCount.toString(),
            );
            ui.updateStats(state.sessionCount, state.lifetimeCount);
          }
          log("Cooldown active...", "success");
          await sleep(profile.cooldown, profile.cooldown + 2000);
        } else {
          log("❌ Confirm dialog missing?", "err");
        }
      },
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
      onResume: () => controller.start(),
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
  },
};
