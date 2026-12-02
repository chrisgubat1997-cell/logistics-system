/* LOGIS-TECH SYSTEM — Maintenance Mode client control */
(function () {
  "use strict";
  const API_URL = "https://script.google.com/macros/s/AKfycbyC7CzJL5zRf607d9q_ru93UeAoeeZqkBZMDpKo-XQzKBrS6KKXRFQYMY7c8O9o9lrX/exec";
  let lastEnabled = false, pollHandle = null, controlsBound = false, environmentControlsBound = false, lastEnvironment = "";
  function getAccount() {
    try { const raw = JSON.parse(localStorage.getItem("logitechUser") || "{}"); return raw.account || raw.user || raw; }
    catch (e) { return {}; }
  }
  function getRole() {
    const a=getAccount();
    return String(a.role || a.ROLE || a.accountType || a.account_type || "").trim().toUpperCase();
  }
  function getToken() {
    const a=getAccount();
    return String(a.sessionToken || a.session_token || a.token || "").trim();
  }
  async function request(action,data) {
    const response=await fetch(API_URL,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({action:action,data:Object.assign({sessionToken:getToken()},data||{})})});
    const result=await response.json();
    if(!response.ok||!result||result.success!==true){const error=new Error(result&&(result.message||result.error)||"Unable to contact system control.");error.code=result&&result.code;throw error;}
    return result;
  }
  async function refreshEnvironmentStatus() {
    try {
      const status = await request("getDatabaseEnvironmentStatus");
      const environment = String(status.environment || "LIVE").toUpperCase();
      const account = getAccount();
      const control = document.getElementById("databaseEnvironmentControl");
      if (control) control.style.display = getRole() === "ADMIN" ? "" : "none";
      const dot = document.getElementById("databaseEnvironmentDot");
      const title = document.getElementById("databaseEnvironmentText");
      const detail = document.getElementById("databaseEnvironmentDetail");
      const liveButton = document.getElementById("switchToLiveBtn");
      const demoButton = document.getElementById("switchToDemoBtn");
      if (dot) dot.className = "system-control-dot " + (environment === "DEMO" ? "offline" : "online");
      if (title) title.textContent = environment + " MODE";
      if (detail) detail.textContent = status.message || "Global server setting";
      if (liveButton) liveButton.disabled = environment === "LIVE";
      if (demoButton) {
        demoButton.disabled = environment === "DEMO" || status.greenmetalDemoConfigured !== true;
        demoButton.title = status.greenmetalDemoConfigured ? "Switch all users to isolated GEMCOR DEMO" : "DEMO storage is not fully configured";
      }
      let banner = document.getElementById("globalEnvironmentBanner");
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "globalEnvironmentBanner";
        banner.style.cssText = "position:sticky;top:0;z-index:10000;text-align:center;padding:7px 12px;font:700 12px/1.4 Arial,sans-serif;letter-spacing:1px";
        document.body.insertBefore(banner, document.body.firstChild);
      }
      banner.textContent = environment === "DEMO" ? "DEMO MODE — TEST DATA ONLY · DO NOT ENTER LIVE TRANSACTIONS" : "";
      banner.style.display = environment === "DEMO" ? "block" : "none";
      banner.style.background = "#fff1c2";
      banner.style.color = "#7a4b00";
      if (account.databaseEnvironment && account.databaseEnvironment !== environment) {
        localStorage.removeItem("logitechLoggedIn");
        localStorage.removeItem("logitechUser");
        window.alert("The system environment was changed by an administrator. Please log in again.");
        window.location.href = "login.html";
        return;
      }
      lastEnvironment = environment;
    } catch (error) {
      if (/ENVIRONMENT_CHANGED|SESSION_EXPIRED|INVALID_SESSION/.test(error.message)) {
        localStorage.removeItem("logitechLoggedIn");
        localStorage.removeItem("logitechUser");
        window.location.href = "login.html";
      }
    }
  }

  function ensureEnvironmentModal() {
    let style = document.getElementById("environmentModalStyles");
    if (!style) {
      style = document.createElement("style");
      style.id = "environmentModalStyles";
      style.textContent = `
        .env-modal-backdrop{position:fixed;inset:0;z-index:20000;display:none;align-items:center;justify-content:center;padding:22px;background:rgba(5,20,43,.62);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px)}
        .env-modal-backdrop.visible{display:flex;animation:envFadeIn .18s ease-out}
        .env-modal{width:min(100%,490px);overflow:hidden;border:1px solid rgba(255,255,255,.7);border-radius:22px;background:#fff;box-shadow:0 28px 90px rgba(0,15,40,.32);font-family:inherit;animation:envModalIn .22s cubic-bezier(.2,.8,.2,1)}
        .env-modal-top{padding:27px 30px 20px;text-align:center;background:linear-gradient(145deg,#f3f7fc,#fff)}
        .env-modal-symbol{display:grid;place-items:center;width:62px;height:62px;margin:0 auto 15px;border-radius:19px;background:#fff3d9;color:#a96a00;font-size:28px;box-shadow:0 7px 22px rgba(169,106,0,.12)}
        .env-modal-symbol.live{background:#e9f7ef;color:#168653}
        .env-modal h3{margin:0;color:#102f59;font-size:21px;font-weight:800;letter-spacing:-.35px}
        .env-modal-subtitle{margin:8px 0 0;color:#6c7888;font-size:13px;line-height:1.55}
        .env-modal-body{padding:21px 30px 25px}
        .env-modal-route{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 0 18px}
        .env-modal-chip{padding:8px 13px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;color:#526174;font-size:11px;font-weight:800;letter-spacing:.8px}
        .env-modal-chip.active{border-color:#c8e8d6;background:#eaf7ef;color:#168653}
        .env-modal-arrow{color:#94a3b8;font-size:19px}
        .env-modal-warning{display:flex;gap:11px;padding:13px 14px;border:1px solid #f1dfb7;border-radius:12px;background:#fffaf0;color:#76551a;font-size:12px;line-height:1.55}
        .env-modal-warning strong{display:block;margin-bottom:2px;color:#69480d;font-size:12px}
        .env-modal-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:22px}
        .env-modal-btn{min-height:42px;padding:0 18px;border:1px solid #dbe2ea;border-radius:10px;background:#fff;color:#435166;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;transition:.18s ease}
        .env-modal-btn:hover{transform:translateY(-1px);box-shadow:0 5px 14px rgba(15,40,70,.1)}
        .env-modal-btn.primary{border-color:#0b3768;background:#0b3768;color:#fff}
        .env-modal-btn.primary.demo{border-color:#b3d52e;background:#b3d52e;color:#17304b}
        .env-modal-btn:disabled{opacity:.55;cursor:wait;transform:none}
        @keyframes envFadeIn{from{opacity:0}to{opacity:1}}
        @keyframes envModalIn{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
        @media(max-width:520px){.env-modal-top{padding:23px 20px 17px}.env-modal-body{padding:18px 20px 22px}.env-modal-actions{flex-direction:column-reverse}.env-modal-btn{width:100%}}
      `;
      document.head.appendChild(style);
    }
    let backdrop = document.getElementById("environmentConfirmModal");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.id = "environmentConfirmModal";
      backdrop.className = "env-modal-backdrop";
      backdrop.innerHTML = '<section class="env-modal" role="dialog" aria-modal="true" aria-labelledby="envModalTitle"><div class="env-modal-top"><div class="env-modal-symbol" id="envModalSymbol">⚠</div><h3 id="envModalTitle">Switch database environment?</h3><p class="env-modal-subtitle" id="envModalSubtitle"></p></div><div class="env-modal-body"><div class="env-modal-route"><span class="env-modal-chip" id="envModalFrom">LIVE</span><span class="env-modal-arrow">→</span><span class="env-modal-chip active" id="envModalTo">DEMO</span></div><div class="env-modal-warning"><span>ⓘ</span><div><strong>Important system-wide change</strong><span id="envModalWarningText">All active users will be logged out and must sign in again.</span></div></div><div class="env-modal-actions"><button type="button" class="env-modal-btn" id="envModalCancel">Cancel</button><button type="button" class="env-modal-btn primary demo" id="envModalConfirm">Switch to DEMO</button></div></div></section>';
      document.body.appendChild(backdrop);
      backdrop.addEventListener("click", function(event) { if (event.target === backdrop) backdrop.classList.remove("visible"); });
      document.addEventListener("keydown", function(event) { if (event.key === "Escape" && backdrop.classList.contains("visible")) backdrop.classList.remove("visible"); });
    }
    return backdrop;
  }

  function confirmEnvironmentChange(target) {
    const modal = ensureEnvironmentModal();
    const current = target === "DEMO" ? "LIVE" : "DEMO";
    const isDemo = target === "DEMO";
    modal.querySelector("#envModalTitle").textContent = isDemo ? "Switch to DEMO mode?" : "Return to LIVE mode?";
    modal.querySelector("#envModalSubtitle").textContent = isDemo
      ? "You are about to move the entire LOGIS-TECH SYSTEM to its isolated testing environment."
      : "You are about to reconnect the entire LOGIS-TECH SYSTEM to production data.";
    modal.querySelector("#envModalFrom").textContent = current;
    modal.querySelector("#envModalTo").textContent = target;
    modal.querySelector("#envModalSymbol").textContent = isDemo ? "⚠" : "↗";
    modal.querySelector("#envModalSymbol").className = "env-modal-symbol" + (isDemo ? "" : " live");
    modal.querySelector("#envModalWarningText").textContent = isDemo
      ? "Every active user will be logged out. GEMCOR test spreadsheets and DEMO Drive folders will be used. Greenlight is unavailable in DEMO."
      : "Every active user will be logged out. All new activity will use the LIVE production spreadsheets and Drive folders.";
    const confirm = modal.querySelector("#envModalConfirm");
    confirm.textContent = isDemo ? "Switch to DEMO" : "Switch to LIVE";
    confirm.className = "env-modal-btn primary" + (isDemo ? " demo" : "");
    modal.classList.add("visible");
    return new Promise(function(resolve) {
      const cancel = modal.querySelector("#envModalCancel");
      function finish(value) {
        modal.classList.remove("visible");
        cancel.removeEventListener("click", onCancel);
        confirm.removeEventListener("click", onConfirm);
        resolve(value);
      }
      function onCancel() { finish(false); }
      function onConfirm() { finish(true); }
      cancel.addEventListener("click", onCancel);
      confirm.addEventListener("click", onConfirm);
    });
  }

  async function changeEnvironment(target) {
    if (getRole() !== "ADMIN") return;
    if (!await confirmEnvironmentChange(target)) return;
    const feedback = document.getElementById("databaseEnvironmentFeedback");
    const buttons = [document.getElementById("switchToLiveBtn"), document.getElementById("switchToDemoBtn")];
    buttons.forEach(function(button) { if (button) button.disabled = true; });
    if (feedback) { feedback.className = "system-control-feedback"; feedback.textContent = "Changing global environment…"; }
    try {
      const result = await request("setDatabaseEnvironment", { environment: target });
      if (feedback) { feedback.className = "system-control-feedback success"; feedback.textContent = result.message || ("Environment changed to " + target + "."); }
      localStorage.removeItem("logitechLoggedIn");
      localStorage.removeItem("logitechUser");
      const modal = ensureEnvironmentModal();
      modal.querySelector("#envModalTitle").textContent = target + " MODE IS NOW ACTIVE";
      modal.querySelector("#envModalSubtitle").textContent = result.message || "The database environment has been changed successfully.";
      modal.querySelector("#envModalSymbol").textContent = "✓";
      modal.querySelector("#envModalSymbol").className = "env-modal-symbol live";
      modal.querySelector(".env-modal-route").style.display = "none";
      modal.querySelector(".env-modal-warning").style.display = "none";
      modal.querySelector("#envModalCancel").style.display = "none";
      const confirm = modal.querySelector("#envModalConfirm");
      confirm.textContent = "Continue to Login";
      confirm.className = "env-modal-btn primary";
      confirm.onclick = function() { window.location.href = "login.html"; };
      modal.classList.add("visible");
    } catch (error) {
      if (feedback) { feedback.className = "system-control-feedback error"; feedback.textContent = error.message; }
      buttons.forEach(function(button) { if (button) button.disabled = false; });
    }
  }

  function bindEnvironmentControls() {
    if (environmentControlsBound) return;
    const live = document.getElementById("switchToLiveBtn");
    const demo = document.getElementById("switchToDemoBtn");
    if (!live || !demo) return;
    environmentControlsBound = true;
    live.addEventListener("click", function() { changeEnvironment("LIVE"); });
    demo.addEventListener("click", function() { changeEnvironment("DEMO"); });
    refreshEnvironmentStatus();
  }

  function ensureOverlay() {
    let overlay=document.getElementById("systemMaintenanceOverlay"); if(overlay)return overlay;
    overlay=document.createElement("div");overlay.id="systemMaintenanceOverlay";
    overlay.innerHTML='<div class="maintenance-overlay-card"><img src="assets/logo.png" alt="LOGIS-TECH SYSTEM logo"><h1>System Under Maintenance</h1><p id="systemMaintenanceOverlayMessage">The system is temporarily unavailable while maintenance is being performed.</p><div class="maintenance-caption">LOGIS-TECH SYSTEM · PLEASE CHECK BACK LATER</div></div>';
    document.body.appendChild(overlay);return overlay;
  }
  function applyStatus(status) {
    const admin=getRole()==="ADMIN",enabled=status.enabled===true;lastEnabled=enabled;
    const control=document.getElementById("systemMaintenanceControl");if(control)control.style.display=admin?"":"none";
    const dot=document.getElementById("maintenanceStatusDot"),title=document.getElementById("maintenanceStatusText"),detail=document.getElementById("maintenanceStatusDetail"),button=document.getElementById("maintenanceToggleBtn");
    if(dot)dot.className="system-control-dot "+(enabled?"offline":"online");
    if(title)title.textContent=enabled?"Maintenance Mode is ON":"System is ONLINE";
    if(detail)detail.textContent=enabled?"Non-admin accounts are blocked":"All authorized users can access the system";
    if(button){button.disabled=!admin;button.textContent=enabled?"▶ Continue System":"■ Stop System";button.classList.toggle("danger",!enabled);button.classList.toggle("secondary",enabled);}
    const overlay=ensureOverlay();
    if(enabled&&!admin){const msg=document.getElementById("systemMaintenanceOverlayMessage");if(msg)msg.textContent=status.message||"The system is temporarily unavailable while maintenance is being performed.";overlay.classList.add("visible");document.body.style.overflow="hidden";}
    else{overlay.classList.remove("visible");document.body.style.overflow="";}
  }
  async function refreshStatus() {
    if(localStorage.getItem("logitechLoggedIn")!=="true"||!getToken())return;
    try{applyStatus(await request("getSystemMaintenanceStatus"));}
    catch(error){
      if(error.code==="MAINTENANCE_MODE"&&getRole()!=="ADMIN")applyStatus({enabled:true});
      else if(/SESSION_EXPIRED|AUTH_REQUIRED|INVALID_SESSION|ENVIRONMENT_CHANGED/.test(error.message)){localStorage.removeItem("logitechLoggedIn");localStorage.removeItem("logitechUser");window.location.href="login.html";}
    }
  }
  async function toggleMaintenance() {
    if(getRole()!=="ADMIN")return;
    const enabled=!lastEnabled;
    const prompt=enabled?"Stop the system for all non-admin users? They will see a maintenance screen until you continue the system.":"Continue the system and restore access for all authorized users.";
    if(!window.confirm(prompt))return;
    const button=document.getElementById("maintenanceToggleBtn"),feedback=document.getElementById("maintenanceControlFeedback");
    if(button){button.disabled=true;button.textContent="Please wait…";}
    if(feedback){feedback.className="system-control-feedback";feedback.textContent="";}
    try{const result=await request("setSystemMaintenanceMode",{enabled:enabled});if(feedback){feedback.className="system-control-feedback success";feedback.textContent=result.message;}await refreshStatus();}
    catch(error){if(feedback){feedback.className="system-control-feedback error";feedback.textContent=error.message;}if(button)button.disabled=false;}
  }
  function bindControls(){
    bindEnvironmentControls();
    const control=document.getElementById("systemMaintenanceControl"),button=document.getElementById("maintenanceToggleBtn");
    if(control&&button&&!controlsBound){controlsBound=true;control.style.display=getRole()==="ADMIN"?"":"none";button.addEventListener("click",toggleMaintenance);refreshStatus();}
  }
  function start(){
    if(localStorage.getItem("logitechLoggedIn")!=="true")return;
    ensureOverlay();refreshStatus();refreshEnvironmentStatus();if(!pollHandle)pollHandle=window.setInterval(function(){refreshStatus();refreshEnvironmentStatus();},15000);
    const observer=new MutationObserver(bindControls);observer.observe(document.body,{childList:true,subtree:true});bindControls();
  }
  window.initializeSystemMaintenanceControls=bindControls;
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();
})();
