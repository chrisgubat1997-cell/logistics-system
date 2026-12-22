/* =========================================================
   LOGIS-TECH SYSTEM — TRANSACTION DRAFTS UI
   Shared UI for authenticated, private, resumable drafts.
   File inputs are intentionally excluded; re-attach them on resume.
========================================================= */
(function () {
  "use strict";
  const MODULE_LABELS = {
    SALES_ORDER: "Sales Order",
    DELIVERY: "Delivery",
    INVOICE: "Invoice",
    PAYMENT: "Payment",
    REQUEST_CENTER_RFP: "Request for Payment Request",
    REQUEST_CENTER_REIMBURSEMENT: "Reimbursement Request",
    REQUEST_CENTER_PAYMENT_REQUEST: "Supplier Payment Request",
    REQUEST_CENTER_CASH_ADVANCE: "Cash Advance Request"
  };

  function controlList(root) {
    const generatedNumbers = new Set(["sonumber", "invoiceno", "paymentno", "drnumber", "deliveryreceiptnumber"]);
    return Array.from(root.querySelectorAll("input,select,textarea")).filter(el => {
      const type = String(el.type || "").toLowerCase();
      const key = String(el.id || el.name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
      return !["file","button","submit","reset","password"].includes(type) && !generatedNumbers.has(key);
    });
  }

  function locatorFor(root, el, all, index) {
    if (el.id) return { kind: "id", value: el.id };
    if (el.name) {
      const matches = all.filter(x => x.name === el.name);
      return { kind: "name", value: el.name, ordinal: matches.indexOf(el) };
    }
    const classes = String(el.className || "").split(/\s+/).filter(Boolean).slice(0, 3);
    if (classes.length) {
      const selector = el.tagName.toLowerCase() + classes.map(c => "." + CSS.escape(c)).join("");
      const matches = Array.from(root.querySelectorAll(selector));
      return { kind: "class", value: selector, ordinal: matches.indexOf(el) };
    }
    return { kind: "index", value: index };
  }

  function readControl(el) {
    const type = String(el.type || "").toLowerCase();
    if (type === "checkbox" || type === "radio") return { checked: !!el.checked, value: el.value };
    if (el.tagName === "SELECT" && el.multiple) {
      return { selected: Array.from(el.options).filter(o => o.selected).map(o => o.value) };
    }
    return { value: el.value };
  }

  function snapshot(root, options) {
    const all = controlList(root);
    const fields = all.map((el, index) => ({
      locator: locatorFor(root, el, all, index),
      tag: el.tagName,
      type: String(el.type || "").toLowerCase(),
      state: readControl(el)
    }));
    const tables = Array.from(root.querySelectorAll("tbody[id]")).map(body => ({
      id: body.id,
      rows: body.rows ? body.rows.length : 0
    }));
    return {
      version: 1,
      fields: fields,
      tables: tables,
      meta: options.getMeta ? options.getMeta() : {},
      savedAt: new Date().toISOString()
    };
  }

  function resolveControl(root, locator, all) {
    if (!locator) return null;
    if (locator.kind === "id") return root.querySelector("#" + CSS.escape(locator.value)) || document.getElementById(locator.value);
    if (locator.kind === "name") return all.filter(el => el.name === locator.value)[locator.ordinal] || null;
    if (locator.kind === "class") return root.querySelectorAll(locator.value)[locator.ordinal] || null;
    if (locator.kind === "index") return all[locator.value] || null;
    return null;
  }

  function restoreControls(root, data) {
    const fields = Array.isArray(data.fields) ? data.fields : [];
    const all = controlList(root);
    fields.forEach(field => {
      const el = resolveControl(root, field.locator, all);
      if (!el) return;
      const state = field.state || {};
      const type = String(el.type || "").toLowerCase();
      if (type === "checkbox" || type === "radio") {
        el.checked = !!state.checked;
      } else if (el.tagName === "SELECT" && el.multiple) {
        const selected = new Set(state.selected || []);
        Array.from(el.options).forEach(o => { o.selected = selected.has(o.value); });
      } else if (state.value !== undefined) {
        el.value = state.value;
      }
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  async function restoreTableRows(root, data, module) {
    const tables = Array.isArray(data.tables) ? data.tables : [];
    for (const table of tables) {
      const body = root.querySelector("#" + CSS.escape(table.id));
      if (!body || !Number.isFinite(Number(table.rows))) continue;
      let addButton = null;
      if (module === "SALES_ORDER" && table.id === "soItemsBody") addButton = root.querySelector(".add-item-btn");
      if (module === "INVOICE" && table.id === "invoiceItemsBody") addButton = root.querySelector("#addItemBtn");
      let guard = 0;
      while (addButton && body.rows.length < Number(table.rows) && guard++ < 50) {
        addButton.click();
      }
    }
  }

  function ensureDialog() {
    let dialog = document.getElementById("logisTechDraftDialog");
    if (dialog) return dialog;
    dialog = document.createElement("div");
    dialog.id = "logisTechDraftDialog";
    dialog.style.cssText = "position:fixed;inset:0;z-index:100000;display:none;align-items:center;justify-content:center;background:rgba(15,23,42,.55);padding:20px;";
    dialog.innerHTML = '<section style="width:min(680px,100%);max-height:85vh;overflow:auto;background:#fff;color:#172033;border-radius:16px;padding:22px;box-shadow:0 24px 80px rgba(0,0,0,.25)"><header style="display:flex;align-items:center;justify-content:space-between;gap:12px"><div><h2 style="margin:0;font-size:20px">My Drafts</h2><p id="logisTechDraftSubtitle" style="margin:6px 0 0;color:#64748b;font-size:13px"></p></div><button type="button" data-draft-close style="border:0;background:#f1f5f9;border-radius:9px;padding:8px 12px;cursor:pointer">Close</button></header><div id="logisTechDraftList" style="margin-top:18px"></div><p id="logisTechDraftMessage" role="status" style="font-size:13px;color:#64748b"></p></section>';
    dialog.addEventListener("click", e => { if (e.target === dialog || e.target.closest("[data-draft-close]")) dialog.style.display = "none"; });
    document.body.appendChild(dialog);
    return dialog;
  }

  function mount(options) {
    options = options || {};
    const root = options.root || document.querySelector(".page.active");
    const api = options.api;
    const module = String(options.module || "").toUpperCase();
    if (!root || typeof api !== "function" || !MODULE_LABELS[module] || root.dataset.draftUiMounted === "1") return;
    root.dataset.draftUiMounted = "1";

    const bar = document.createElement("div");
    bar.className = "logistech-draft-toolbar";
    bar.style.cssText = "display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin:0 0 16px;padding:10px 12px;border:1px solid #dbe3ee;border-radius:12px;background:#f8fafc;";
    bar.innerHTML = '<span style="margin-right:auto;font-size:12px;color:#64748b">Advance preparation · Not submitted · Re-attach files when continuing</span><button type="button" data-draft-list style="border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:8px;padding:9px 13px;font-weight:600;cursor:pointer">My Drafts</button><button type="button" data-draft-save style="border:0;background:#1e40af;color:#fff;border-radius:8px;padding:9px 13px;font-weight:600;cursor:pointer">Save to Drafts</button>';
    root.insertBefore(bar, root.firstChild);

    const saveButton = bar.querySelector("[data-draft-save]");
    const listButton = bar.querySelector("[data-draft-list]");
    const label = MODULE_LABELS[module];

    async function saveDraft() {
      saveButton.disabled = true;
      const original = saveButton.textContent;
      saveButton.textContent = "Saving…";
      try {
        const data = snapshot(root, options);
        const name = window.prompt("Draft name:", label + " — " + new Date().toLocaleString("en-PH"));
        if (name === null) { saveButton.textContent = original; return; }
        const result = await api("saveTransactionDraft", {
          module: module,
          draftName: String(name || (label + " Draft")).trim() || (label + " Draft"),
          draftId: root.dataset.activeDraftId || "",
          draftData: data
        });
        if (!result || result.success === false) throw new Error(result && (result.message || result.error) || "Draft was not saved.");
        if (result.draftId) root.dataset.activeDraftId = result.draftId;
        const message = result.message || "Draft saved.";
        saveButton.textContent = "Saved";
        window.setTimeout(() => { saveButton.textContent = original; }, 1300);
        console.info("[LOGIS-TECH DRAFT]", message);
      } catch (error) {
        window.alert("Hindi na-save ang draft: " + (error.message || error));
        saveButton.textContent = original;
      } finally {
        saveButton.disabled = false;
      }
    }

    async function showDrafts() {
      const dialog = ensureDialog();
      const list = dialog.querySelector("#logisTechDraftList");
      const subtitle = dialog.querySelector("#logisTechDraftSubtitle");
      const message = dialog.querySelector("#logisTechDraftMessage");
      subtitle.textContent = label + " · Only drafts saved by your account are shown.";
      list.innerHTML = '<p style="color:#64748b">Loading drafts…</p>';
      message.textContent = "";
      dialog.style.display = "flex";
      try {
        const result = await api("getTransactionDrafts", { module: module });
        const drafts = Array.isArray(result.drafts) ? result.drafts : [];
        if (!drafts.length) {
          list.innerHTML = '<div style="padding:22px;text-align:center;color:#64748b;background:#f8fafc;border-radius:12px">No saved drafts yet.</div>';
          return;
        }
        list.innerHTML = "";
        drafts.forEach(draft => {
          const card = document.createElement("article");
          card.style.cssText = "display:flex;align-items:center;gap:12px;justify-content:space-between;padding:13px 0;border-bottom:1px solid #e2e8f0";
          const info = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = draft.draftName || "Untitled Draft";
          const date = document.createElement("div");
          date.style.cssText = "font-size:12px;color:#64748b;margin-top:4px";
          date.textContent = draft.updatedAt ? "Updated " + new Date(draft.updatedAt).toLocaleString("en-PH") : "Saved draft";
          info.append(title, date);
          const actions = document.createElement("div");
          actions.style.cssText = "display:flex;gap:6px;flex-shrink:0";
          const resume = document.createElement("button");
          resume.type = "button"; resume.textContent = "Continue";
          resume.style.cssText = "border:0;background:#1e40af;color:white;border-radius:8px;padding:8px 11px;cursor:pointer";
          resume.addEventListener("click", async () => {
            resume.disabled = true; resume.textContent = "Opening…";
            try {
              const loaded = await api("getTransactionDraft", { draftId: draft.draftId });
              if (!loaded || loaded.success === false) throw new Error(loaded && (loaded.message || loaded.error) || "Draft could not be opened.");
              const saved = loaded.draft || {};
              const data = saved.draftData || {};
              if (options.beforeRestore) await options.beforeRestore(data.meta || {}, data);
              await restoreTableRows(root, data, module);
              restoreControls(root, data);
              root.dataset.activeDraftId = saved.draftId;
              dialog.style.display = "none";
              if (options.afterRestore) await options.afterRestore(data.meta || {}, data);
              root.scrollIntoView({ behavior: "smooth", block: "start" });
              message.textContent = "Draft opened. Review the details before submitting.";
            } catch (error) {
              window.alert("Hindi mabuksan ang draft: " + (error.message || error));
            } finally { resume.disabled = false; resume.textContent = "Continue"; }
          });
          const remove = document.createElement("button");
          remove.type = "button"; remove.textContent = "Delete";
          remove.style.cssText = "border:1px solid #fecaca;background:#fff;color:#b91c1c;border-radius:8px;padding:8px 10px;cursor:pointer";
          remove.addEventListener("click", async () => {
            if (!window.confirm("Delete this draft? This cannot be undone.")) return;
            remove.disabled = true;
            try { await api("deleteTransactionDraft", { draftId: draft.draftId }); card.remove(); }
            catch (error) { window.alert(error.message || String(error)); remove.disabled = false; }
          });
          actions.append(resume, remove);
          card.append(info, actions);
          list.appendChild(card);
        });
      } catch (error) {
        list.innerHTML = "";
        const p = document.createElement("p");
        p.style.color = "#b91c1c"; p.textContent = error.message || "Unable to load drafts.";
        list.appendChild(p);
      }
    }

    saveButton.addEventListener("click", saveDraft);
    listButton.addEventListener("click", showDrafts);
  }

  window.LogisTechDrafts = { mount: mount };
})();