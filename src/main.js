import { InteractionCleaner } from "./cleaner/controller.js";
import { RelationManager } from "./relations/manager.js";
import { CONFIG, STORAGE_KEYS } from "./shared/utils.js";

function isOnCleanerRoute() {
  return CONFIG.cleanerRoutes.some((route) =>
    window.location.pathname.startsWith(route),
  );
}

const MasterUI = {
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
      transition: "all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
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

    if (
      (localStorage.getItem(STORAGE_KEYS.cleanerRunning) === "true" ||
        sessionStorage.getItem(STORAGE_KEYS.cleanerForceOpen) === "true") &&
      isOnCleanerRoute()
    ) {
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
      transition: "opacity 0.4s ease",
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
      event.currentTarget.style.transform = on
        ? "translateY(-8px)"
        : "translateY(0)";
      event.currentTarget.style.background = on
        ? "rgba(255,255,255,0.08)"
        : "rgba(255,255,255,0.05)";
    };

    const rel = document.getElementById("card-rel");
    rel.onmouseenter = (e) => hover(e, true);
    rel.onmouseleave = (e) => hover(e, false);
    rel.onclick = () => {
      overlay.style.opacity = "0";
      setTimeout(() => {
        overlay.remove();
        if (window.location.pathname !== CONFIG.virtualRoute) {
          history.pushState({}, "", CONFIG.virtualRoute);
        }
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
      } else if (
        confirm("This tool requires the 'Your Activity' page. Redirect now?")
      ) {
        sessionStorage.setItem(STORAGE_KEYS.cleanerForceOpen, "true");
        window.location.href =
          "https://www.instagram.com/your_activity/interactions/likes";
      }
    };

    document.getElementById("close-dash").onclick = () => {
      overlay.style.opacity = "0";
      setTimeout(() => overlay.remove(), 400);
    };
  },
};

if (window.location.pathname === CONFIG.virtualRoute) {
  RelationManager.start();
} else if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", () => MasterUI.init());
} else {
  MasterUI.init();
}
