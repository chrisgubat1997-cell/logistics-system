/* LOGIS-TECH Offline Queue — v1
 * Initial offline write support: Sales Order records without attachments.
 * Local queue is scoped by environment + company. Server remains source of truth.
 */
(function () {
  "use strict";
  const DB_NAME = "LOGIS_TECH_OFFLINE_QUEUE";
  const DB_VERSION = 1;
  const STORE = "jobs";
  const API_URL = "https://script.google.com/macros/s/AKfycbyC7CzJL5zRf607d9q_ru93UeAoeeZqkBZMDpKo-XQzKBrS6KKXRFQYMY7c8O9o9lrX/exec";
  let dbPromise;
  let syncing = false;

  function account() {
    try { return JSON.parse(localStorage.getItem("logitechUser") || "{}"); }
    catch (e) { return {}; }
  }
  function identity() {
    const a = account(), u = a.account || a.user || a;
    return {
      environment: String(a.databaseEnvironment || u.databaseEnvironment || "LIVE").toUpperCase(),
      company: String(a.activeCompany || u.activeCompany || a.defaultCompany || u.defaultCompany || "UNASSIGNED").toUpperCase(),
      token: String(a.sessionToken || a.session_token || a.token || u.sessionToken || u.session_token || "")
    };
  }
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("scope", "scope", { unique: false });
          store.createIndex("status", "status", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Unable to open offline queue."));
    });
    return dbPromise;
  }
  async function transact(mode, work) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result;
      try { result = work(store); } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
      tx.onerror = () => reject(tx.error || new Error("Offline queue transaction failed."));
      tx.onabort = () => reject(tx.error || new Error("Offline queue transaction aborted."));
    });
  }
  async function allJobs() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }
  function scopeKey() {
    const id = identity();
    return id.environment + ":" + id.company;
  }
  async function enqueueSalesOrder(data) {
    const id = identity();
    if (!id.token) throw new Error("Your login session is unavailable. Please sign in again before saving offline.");
    if (id.company === "UNASSIGNED") throw new Error("Active company is not selected.");
    const soNumber = String(data && data.soNumber || "").trim();
    if (!soNumber) throw new Error("Sales Order Number is required for offline saving.");
    const scope = scopeKey();
    const jobId = "SO:" + scope + ":" + soNumber;
    const jobs = await allJobs();
    const existing = jobs.find(j => j.id === jobId);
    if (existing) throw new Error("This Sales Order Number is already in the offline queue (" + existing.status + ").");
    const safePayload = Object.assign({}, data);
    // Never persist the login/session token in the offline database.
    delete safePayload.sessionToken;
    const job = {
      id: jobId, type: "CREATE_SALES_ORDER", action: "createSalesOrder",
      scope: scope, environment: id.environment, company: id.company,
      reference: soNumber, payload: safePayload,
      status: "PENDING", attempts: 0,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      lastError: ""
    };
    await transact("readwrite", store => store.put(job));
    renderStatus();
    dispatch("logistech:offline-queued", { job: job });
    return job;
  }
  function dispatch(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
  }
  async function updateJob(job) {
    job.updatedAt = new Date().toISOString();
    await transact("readwrite", store => store.put(job));
  }
  async function processQueue() {
    if (syncing || !navigator.onLine) return;
    const id = identity();
    if (!id.token) { renderStatus(); return; }
    syncing = true;
    dispatch("logistech:offline-sync-start", {});
    try {
      const jobs = (await allJobs()).filter(j => j.scope === scopeKey() && j.status === "PENDING");
      for (const job of jobs) {
        if (!navigator.onLine) break;
        job.status = "SYNCING";
        job.attempts = Number(job.attempts || 0) + 1;
        job.lastError = "";
        await updateJob(job);
        renderStatus();
        try {
          const payload = Object.assign({}, job.payload, { sessionToken: id.token });
          const response = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            cache: "no-store",
            body: JSON.stringify({ action: job.action, data: payload })
          });
          const raw = await response.text();
          let result;
          try { result = JSON.parse(raw); } catch (e) { throw new Error("Invalid server response."); }
          if (!response.ok || !result || result.success !== true) {
            const message = result && (result.message || result.error) || ("HTTP " + response.status);
            // Authentication and validation errors are not retried automatically.
            job.status = "FAILED";
            job.lastError = message;
          } else {
            job.status = "SYNCED";
            job.syncedAt = new Date().toISOString();
            job.serverResult = {
              soNumber: result.soNumber || result.data && (result.data.soNumber || result.data.SO_NUMBER) || job.reference
            };
          }
        } catch (error) {
          job.status = navigator.onLine ? "PENDING" : "PENDING";
          job.lastError = error.message || "Network error. Will retry when online.";
          if (!navigator.onLine) { await updateJob(job); break; }
        }
        await updateJob(job);
        dispatch("logistech:offline-job-updated", { job: job });
        renderStatus();
      }
    } finally {
      syncing = false;
      renderStatus();
      dispatch("logistech:offline-sync-complete", {});
    }
  }
  async function retryFailed() {
    const jobs = (await allJobs()).filter(j => j.scope === scopeKey() && j.status === "FAILED");
    for (const job of jobs) { job.status = "PENDING"; job.lastError = ""; await updateJob(job); }
    await processQueue();
  }
  async function getSummary() {
    const jobs = (await allJobs()).filter(j => j.scope === scopeKey());
    return {
      pending: jobs.filter(j => j.status === "PENDING" || j.status === "SYNCING").length,
      failed: jobs.filter(j => j.status === "FAILED").length,
      synced: jobs.filter(j => j.status === "SYNCED").length,
      jobs: jobs.sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    };
  }
  async function renderStatus() {
    let el = document.getElementById("logistechOfflineStatus");
    if (!el) {
      el = document.createElement("button");
      el.id = "logistechOfflineStatus";
      el.type = "button";
      el.className = "logistech-offline-status";
      el.addEventListener("click", showPanel);
      document.body.appendChild(el);
    }
    const online = navigator.onLine;
    let summary = { pending: 0, failed: 0 };
    try { summary = await getSummary(); } catch (e) {}
    el.classList.toggle("is-offline", !online);
    el.classList.toggle("has-pending", summary.pending > 0);
    el.classList.toggle("has-failed", summary.failed > 0);
    el.textContent = (online ? "● ONLINE" : "● OFFLINE") +
      (summary.pending ? " · " + summary.pending + " PENDING" : "") +
      (summary.failed ? " · " + summary.failed + " FAILED" : "");
    el.title = "Click to view offline transactions and sync status";
  }
  async function showPanel() {
    const summary = await getSummary();
    let panel = document.getElementById("logistechOfflinePanel");
    if (panel) panel.remove();
    panel = document.createElement("section");
    panel.id = "logistechOfflinePanel";
    panel.className = "logistech-offline-panel";
    const heading = document.createElement("div");
    heading.className = "offline-panel-heading";
    heading.innerHTML = '<strong>Offline Sync Center</strong><button type="button" aria-label="Close">×</button>';
    heading.querySelector("button").onclick = () => panel.remove();
    panel.appendChild(heading);
    const counts = document.createElement("p");
    counts.textContent = summary.pending + " pending · " + summary.failed + " failed · " + summary.synced + " synced";
    panel.appendChild(counts);
    const list = document.createElement("div");
    list.className = "offline-job-list";
    summary.jobs.slice(0, 30).forEach(job => {
      const row = document.createElement("div");
      row.className = "offline-job-row";
      const name = document.createElement("strong"); name.textContent = job.reference;
      const meta = document.createElement("span"); meta.textContent = job.type.replaceAll("_", " ") + " · " + job.status;
      row.append(name, meta);
      if (job.lastError) { const error = document.createElement("small"); error.textContent = job.lastError; row.appendChild(error); }
      list.appendChild(row);
    });
    if (!summary.jobs.length) { list.textContent = "No offline transactions."; }
    panel.appendChild(list);
    const actions = document.createElement("div");
    actions.className = "offline-panel-actions";
    const sync = document.createElement("button"); sync.type = "button"; sync.textContent = "SYNC NOW"; sync.onclick = processQueue;
    const retry = document.createElement("button"); retry.type = "button"; retry.textContent = "RETRY FAILED"; retry.onclick = retryFailed;
    actions.append(sync, retry); panel.appendChild(actions);
    document.body.appendChild(panel);
  }
  window.LogisTechOffline = {
    enqueueSalesOrder: enqueueSalesOrder,
    processQueue: processQueue,
    retryFailed: retryFailed,
    getSummary: getSummary,
    renderStatus: renderStatus
  };
  window.addEventListener("online", () => { renderStatus(); setTimeout(processQueue, 1200); });
  window.addEventListener("offline", renderStatus);
  window.addEventListener("logistech:offline-queued", renderStatus);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { renderStatus(); if (navigator.onLine) processQueue(); } });
  renderStatus();
  if (navigator.onLine) setTimeout(processQueue, 2500);
})();
