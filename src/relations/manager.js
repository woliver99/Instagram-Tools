import {
  CONFIG,
  escapeHtml,
  getCookie,
  injectStyles,
  sleep,
} from "../shared/utils.js";
import {
  checkFriendshipStatuses,
  fetchExpectedCounts,
  fetchFollowingComplete,
  fetchList,
  unfollowUser,
} from "./api.js";
import { loadRelationsConfig, saveRelationsConfig } from "./storage.js";
import relationsStyles from "./styles.css?inline";

const STYLE_ID = "ig-tools-relations-styles";
const COUNT_GAP_WARNING_THRESHOLD = 2;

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
  if (Number.isFinite(expected)) {
    return `${fetched} / ${expected}`;
  }
  return String(fetched);
}

export const RelationManager = {
  start() {
    document.title = `${CONFIG.appName} — Relation Manager`;
    injectStyles(STYLE_ID, relationsStyles);

    const appConfig = loadRelationsConfig();

    const manager = {
      state: {
        following: [],
        followers: [],
        nonFollowers: [],
        mutuals: [],
        expectedCounts: null,
        selection: new Set(),
        isScanning: false,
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
        document.getElementById("btn-init-scan").onclick = () =>
          this.performScan();
        document.getElementById("nav-scan").onclick = () => this.performScan();
        document.getElementById("btn-execute").onclick = () =>
          this.executeBatch();
        document.getElementById("btn-toggle-all").onclick = () =>
          this.toggleSelection();
        document.getElementById("btn-exit").onclick = () => {
          window.location.href = "/";
        };
        ["non", "mut", "wl"].forEach((key) => {
          document.getElementById(`nav-${key}`).onclick = () =>
            this.switchView(key);
        });
      },

      updateTotalsUI() {
        const box = document.getElementById("scan-totals");
        if (!box) return;
        box.style.display = "flex";
        document.getElementById("total-following").innerText = formatTotalLabel(
          this.state.following.length,
          this.state.expectedCounts?.followingCount,
        );
        document.getElementById("total-followers").innerText = formatTotalLabel(
          this.state.followers.length,
          this.state.expectedCounts?.followerCount,
        );
      },

      renderWarningBanner(
        followingResult,
        followersResult,
        expectedCounts,
        recoveredFromShowMany,
      ) {
        const container = document.getElementById("scan-warning-container");
        if (!container) return;

        const warnings = [];
        if (followingResult.truncated) {
          warnings.push(
            `Following list is incomplete (${followingResult.users.length} fetched): ${followingResult.errorReason || "Unknown error"}.`,
          );
        }
        if (followersResult.truncated) {
          warnings.push(
            `Followers list is incomplete (${followersResult.users.length} fetched): ${followersResult.errorReason || "Unknown error"}.`,
          );
        }

        const totalDuplicates = followingResult.duplicateCount || 0;
        if (totalDuplicates > 0) {
          const recoveryNote =
            followingResult.recoveredBySecondPass > 0
              ? ` Reverse-order pass recovered ${followingResult.recoveredBySecondPass} additional account(s).`
              : "";
          warnings.push(
            `Following pagination returned ${totalDuplicates} duplicate entr${totalDuplicates === 1 ? "y" : "ies"} across pages (Instagram may have re-ranked offsets).${recoveryNote}`,
          );
        }

        if (followersResult.duplicateCount > 0) {
          warnings.push(
            `Followers pagination returned ${followersResult.duplicateCount} duplicate entr${followersResult.duplicateCount === 1 ? "y" : "ies"}.`,
          );
        }

        if (recoveredFromShowMany > 0) {
          warnings.push(
            `Cross-check (show_many) recovered ${recoveredFromShowMany} mutual account(s) that following pagination skipped.`,
          );
        }

        if (expectedCounts) {
          const followingGap =
            expectedCounts.followingCount - this.state.following.length;
          if (followingGap > COUNT_GAP_WARNING_THRESHOLD) {
            warnings.push(
              `Fetched ${this.state.following.length} of ${expectedCounts.followingCount} expected following (${followingGap} missing).`,
            );
          }
          const followerGap =
            expectedCounts.followerCount - this.state.followers.length;
          if (followerGap > COUNT_GAP_WARNING_THRESHOLD) {
            warnings.push(
              `Fetched ${this.state.followers.length} of ${expectedCounts.followerCount} expected followers (${followerGap} missing).`,
            );
          }
        }

        if (warnings.length === 0) {
          container.innerHTML = "";
          return;
        }

        const isCritical =
          followingResult.truncated ||
          followersResult.truncated ||
          (expectedCounts &&
            expectedCounts.followingCount - this.state.following.length >
              COUNT_GAP_WARNING_THRESHOLD);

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
        const warningContainer = document.getElementById(
          "scan-warning-container",
        );
        if (warningContainer) warningContainer.innerHTML = "";

        const grid = document.getElementById("grid-container");
        grid.innerHTML = `
          <div class="overlay-center">
            <h3 style="color:var(--text-primary); margin-bottom:8px; font-size:24px">Scanning Relations...</h3>
            <p style="color:var(--text-secondary); font-size:15px">Fetched: <span id="progress-val" style="color:var(--accent-blue); font-variant-numeric:tabular-nums;">0 following, 0 followers</span></p>
            <p id="progress-status" style="color:var(--accent-warning); font-size:13px; min-height:20px; margin-top:4px;"></p>
          </div>
        `;

        const progress = { following: 0, followers: 0 };
        const updateProgressUI = (statusText = "") => {
          const valEl = document.getElementById("progress-val");
          if (valEl) {
            valEl.innerText = `${formatTotalLabel(progress.following, this.state.expectedCounts?.followingCount)} following, ${formatTotalLabel(progress.followers, this.state.expectedCounts?.followerCount)} followers`;
          }
          const statusEl = document.getElementById("progress-status");
          if (statusEl) {
            statusEl.innerText = statusText;
          }
        };

        try {
          updateProgressUI("Checking profile totals...");
          const expectedCounts = await fetchExpectedCounts(uid);
          this.state.expectedCounts = expectedCounts;

          updateProgressUI("Fetching following list...");
          const followingResult = await fetchFollowingComplete(
            uid,
            (count, statusNote) => {
              progress.following = count;
              updateProgressUI(statusNote || "Fetching following list...");
            },
          );

          updateProgressUI("Pausing briefly before fetching followers...");
          await sleep(1000);

          updateProgressUI("Fetching followers list...");
          const followersResult = await fetchList(
            uid,
            "followers",
            (count, statusNote) => {
              progress.followers = count;
              updateProgressUI(statusNote || "Fetching followers list...");
            },
          );

          const followingMap = new Map(
            followingResult.users.map((u) => [u.id, u]),
          );
          const followerSet = new Set(followersResult.users.map((u) => u.id));

          // Cross-check followers missing from following/ only if duplicates or a count gap occurred
          let recoveredFromShowMany = 0;
          const followingLooksIncomplete =
            followingResult.duplicateCount > 0 ||
            followingResult.truncated ||
            (expectedCounts &&
              followingMap.size < expectedCounts.followingCount);

          if (followingLooksIncomplete) {
            const candidateFollowers = followersResult.users.filter(
              (u) => !followingMap.has(u.id),
            );
            if (candidateFollowers.length > 0) {
              updateProgressUI(
                `Cross-checking ${candidateFollowers.length} follower statuses...`,
              );
              const statuses = await checkFriendshipStatuses(
                candidateFollowers.map((u) => u.id),
                (done, total) => {
                  updateProgressUI(
                    `Cross-checking follower statuses (${done}/${total})...`,
                  );
                },
              );
              for (const u of candidateFollowers) {
                if (statuses.get(u.id) === true) {
                  followingMap.set(u.id, u);
                  recoveredFromShowMany++;
                }
              }
            }
          }

          this.state.following = Array.from(followingMap.values());
          this.state.followers = followersResult.users;
          this.state.nonFollowers = this.state.following.filter(
            (u) => !followerSet.has(u.id),
          );
          this.state.mutuals = this.state.following.filter((u) =>
            followerSet.has(u.id),
          );

          this.updateTotalsUI();
          document.getElementById("badge-non").innerText =
            this.state.nonFollowers.length;
          document.getElementById("badge-mut").innerText =
            this.state.mutuals.length;
          document.getElementById("badge-wl").innerText =
            appConfig.whitelist.length;

          this.renderWarningBanner(
            followingResult,
            followersResult,
            expectedCounts,
            recoveredFromShowMany,
          );
          this.switchView("non");
        } finally {
          this.state.isScanning = false;
        }
      },

      switchView(type) {
        document
          .querySelectorAll(".menu-item")
          .forEach((el) => el.classList.remove("active"));
        const navItem = document.getElementById(`nav-${type}`);
        if (navItem) navItem.classList.add("active");

        let list = [];
        if (type === "non") list = this.state.nonFollowers;
        if (type === "mut") list = this.state.mutuals;
        if (type === "wl") {
          const combined = new Map();
          for (const u of [...this.state.following, ...this.state.followers]) {
            if (!combined.has(u.username)) {
              combined.set(u.username, u);
            }
          }
          list = appConfig.whitelist.map((username) => {
            if (combined.has(username)) return combined.get(username);
            return {
              id: `wl:${username}`,
              username,
              full_name: "Not in current scan",
              profile_pic_url: "",
              isPlaceholder: true,
            };
          });
        }

        this.currentList = list;
        this.state.selection.clear();
        this.renderGrid();
      },

      getSelectableUsers() {
        return this.currentList.filter(
          (u) => !u.isPlaceholder && !appConfig.whitelist.includes(u.username),
        );
      },

      renderGrid() {
        const grid = document.getElementById("grid-container");
        grid.innerHTML = "";
        this.updateControls();

        if (this.currentList.length === 0) {
          grid.innerHTML = `<div class="overlay-center"><p style="color:var(--text-secondary); font-size:16px">No users found in this category.</p></div>`;
          return;
        }

        const nonFollowerIds = new Set(
          this.state.nonFollowers.map((u) => u.id),
        );

        this.currentList.forEach((u) => {
          const isWl = appConfig.whitelist.includes(u.username);
          const card = document.createElement("div");
          card.className = `user-card${isWl ? " wl" : ""}`;
          card.dataset.userId = u.id;

          const safeUsername = escapeHtml(u.username);
          const safeFullName = escapeHtml(u.full_name || "");
          const avatarClass = u.isPlaceholder
            ? ""
            : nonFollowerIds.has(u.id)
              ? "status-danger"
              : "status-success";
          const avatarMarkup = u.profile_pic_url
            ? `<img src="${escapeHtml(u.profile_pic_url)}" class="avatar ${avatarClass}" alt="${safeUsername}">`
            : `<div class="avatar-placeholder">${escapeHtml((u.username || "?").charAt(0))}</div>`;

          card.innerHTML = `
            ${avatarMarkup}
            <div style="font-weight:700; font-size:16px; margin-bottom:4px; color:var(--text-primary)">${safeUsername}</div>
            <div style="font-size:13px; color:var(--text-secondary); margin-bottom:20px; height:18px; overflow:hidden; white-space:nowrap; text-overflow:ellipsis">${safeFullName}</div>
            <div style="display:flex; justify-content:center; gap:8px">
              <button class="action-btn btn-select"${u.isPlaceholder ? " disabled" : ""}>Select</button>
              <button class="action-btn btn-whitelist" style="color:${isWl ? "var(--accent-success)" : "var(--text-secondary)"}">${isWl ? "Safe" : "Whitelist"}</button>
            </div>
          `;

          const btnSel = card.querySelector(".btn-select");
          const btnWl = card.querySelector(".btn-whitelist");

          if (!u.isPlaceholder) {
            btnSel.onclick = () => {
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
          }

          btnWl.onclick = () => {
            const currentlyWhitelisted = appConfig.whitelist.includes(
              u.username,
            );
            if (currentlyWhitelisted) {
              appConfig.whitelist = appConfig.whitelist.filter(
                (name) => name !== u.username,
              );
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
            document.getElementById("badge-wl").innerText =
              appConfig.whitelist.length;
            this.updateControls();
          };

          grid.appendChild(card);
        });
      },

      toggleSelection() {
        const selectable = this.getSelectableUsers();
        const allSelected =
          selectable.length > 0 &&
          selectable.every((u) => this.state.selection.has(u));

        this.state.selection.clear();
        const selectableIds = new Set(selectable.map((u) => u.id));
        const cards = document.querySelectorAll(".user-card");

        if (!allSelected) {
          selectable.forEach((u) => this.state.selection.add(u));
          cards.forEach((card) => {
            const btn = card.querySelector(".btn-select");
            if (
              !card.classList.contains("wl") &&
              selectableIds.has(card.dataset.userId)
            ) {
              card.classList.add("active");
              applySelectButtonStyle(btn, true);
            } else {
              card.classList.remove("active");
              applySelectButtonStyle(btn, false);
            }
          });
        } else {
          cards.forEach((card) => {
            card.classList.remove("active");
            applySelectButtonStyle(card.querySelector(".btn-select"), false);
          });
        }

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
          const allSelected =
            selectable.length > 0 &&
            selectable.every((u) => this.state.selection.has(u));
          btnToggleAll.innerText = allSelected ? "Deselect All" : "Select All";
        }
      },

      async executeBatch() {
        const targets = Array.from(this.state.selection).filter(
          (u) => !u.isPlaceholder,
        );
        if (targets.length === 0) return;
        if (!confirm(`Unfollow ${targets.length} users?`)) return;

        const btn = document.getElementById("btn-execute");
        for (let i = 0; i < targets.length; i++) {
          const u = targets[i];
          btn.innerText = `... ${i + 1}/${targets.length}`;
          const ok = await unfollowUser(u.id);
          if (ok) {
            this.state.selection.delete(u);
          }
          await sleep(Math.random() * 2000 + 2000);
        }

        btn.innerText = "Done";
        alert("Batch operation completed");
        this.performScan();
      },
    };

    manager.init();
  },
};
