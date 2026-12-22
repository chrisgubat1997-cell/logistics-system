/* =========================================================
   LOGIS-TECH SYSTEM — PRIVATE TRANSACTION DRAFTS
   Drafts are stored in the active company operational database.
   They are private to the authenticated user and never create
   official SO / DR / Invoice / Payment / Request records.
========================================================= */

const TRANSACTION_DRAFT_MODULES_ = [
  "SALES_ORDER", "DELIVERY", "INVOICE", "PAYMENT", "REQUEST_CENTER_RFP",
  "REQUEST_CENTER_REIMBURSEMENT", "REQUEST_CENTER_PAYMENT_REQUEST", "REQUEST_CENTER_CASH_ADVANCE"
];
const TRANSACTION_DRAFT_HEADERS_ = [
  "DRAFT_ID", "MODULE", "DRAFT_NAME", "DRAFT_DATA", "USER_ID",
  "USERNAME", "COMPANY", "STATUS", "CREATED_AT", "UPDATED_AT"
];

function transactionDraftActor_(payload) {
  return authorizeRole_(payload, [
    "ADMIN", "SALES", "LOGISTICS", "FINANCE", "PAYMENT", "PRODUCTION", "ACCOUNTING"
  ]);
}

function transactionDraftSheet_() {
  const ss = getDatabase();
  let sheet = ss.getSheetByName("TRANSACTION_DRAFTS");
  if (!sheet) {
    sheet = ss.insertSheet("TRANSACTION_DRAFTS");
    sheet.getRange(1, 1, 1, TRANSACTION_DRAFT_HEADERS_.length)
      .setValues([TRANSACTION_DRAFT_HEADERS_]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, TRANSACTION_DRAFT_HEADERS_.length).setFontWeight("bold");
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, TRANSACTION_DRAFT_HEADERS_.length)
      .setValues([TRANSACTION_DRAFT_HEADERS_]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function transactionDraftRows_() {
  const sheet = transactionDraftSheet_();
  if (sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(v => String(v || "").trim());
  return values.slice(1).map((row, index) => {
    const record = {};
    headers.forEach((header, col) => record[header] = row[col]);
    record._row = index + 2;
    return record;
  }).filter(record => record.DRAFT_ID);
}

function transactionDraftOwned_(payload, actor, draftId) {
  const id = String(draftId || "").trim();
  if (!id) throw new Error("Draft ID is required.");
  const row = transactionDraftRows_().find(record =>
    String(record.DRAFT_ID) === id &&
    String(record.USER_ID) === String(actor.userId) &&
    String(record.COMPANY) === String(actor.company) &&
    String(record.STATUS || "ACTIVE") === "ACTIVE"
  );
  if (!row) throw new Error("Draft not found or you do not have permission to access it.");
  return row;
}

function saveTransactionDraft(payload) {
  const actor = transactionDraftActor_(payload);
  const moduleName = String(payload.module || "").trim().toUpperCase();
  if (TRANSACTION_DRAFT_MODULES_.indexOf(moduleName) < 0) {
    throw new Error("Unsupported draft module.");
  }
  const data = payload.draftData;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Draft data is missing or invalid.");
  }
  const json = JSON.stringify(data);
  if (json.length > 45000) {
    throw new Error("Draft is too large to save. Remove large embedded data and try again.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = transactionDraftSheet_();
    const now = new Date();
    const draftId = String(payload.draftId || "").trim();
    const draftName = String(payload.draftName || moduleName.replace(/_/g, " ") + " Draft").trim().slice(0, 160);
    if (draftId) {
      const existing = transactionDraftOwned_(payload, actor, draftId);
      if (String(existing.MODULE) !== moduleName) throw new Error("This draft belongs to another module and cannot be overwritten here.");
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
      const values = headers.map(header => {
        const key = String(header || "").trim();
        if (key === "DRAFT_NAME") return draftName;
        if (key === "DRAFT_DATA") return json;
        if (key === "UPDATED_AT") return now;
        return existing[key] !== undefined ? existing[key] : "";
      });
      sheet.getRange(existing._row, 1, 1, headers.length).setValues([values]);
      return { success: true, draftId: draftId, draftName: draftName, updatedAt: now.toISOString(), message: "Draft updated." };
    }

    const id = Utilities.getUuid();
    const record = {
      DRAFT_ID: id, MODULE: moduleName, DRAFT_NAME: draftName, DRAFT_DATA: json,
      USER_ID: actor.userId, USERNAME: actor.username, COMPANY: actor.company,
      STATUS: "ACTIVE", CREATED_AT: now, UPDATED_AT: now
    };
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    sheet.appendRow(headers.map(header => record[String(header || "").trim()] !== undefined ? record[String(header || "").trim()] : ""));
    return { success: true, draftId: id, draftName: draftName, createdAt: now.toISOString(), message: "Draft saved." };
  } finally {
    lock.releaseLock();
  }
}

function getTransactionDrafts(payload) {
  const actor = transactionDraftActor_(payload);
  const moduleName = String(payload.module || "").trim().toUpperCase();
  const records = transactionDraftRows_().filter(record =>
    String(record.USER_ID) === String(actor.userId) &&
    String(record.COMPANY) === String(actor.company) &&
    String(record.STATUS || "ACTIVE") === "ACTIVE" &&
    (!moduleName || String(record.MODULE) === moduleName)
  ).sort((a, b) => new Date(b.UPDATED_AT).getTime() - new Date(a.UPDATED_AT).getTime());
  return {
    success: true,
    drafts: records.map(record => ({
      draftId: String(record.DRAFT_ID),
      module: String(record.MODULE),
      draftName: String(record.DRAFT_NAME || "Untitled Draft"),
      createdAt: record.CREATED_AT,
      updatedAt: record.UPDATED_AT
    }))
  };
}

function getTransactionDraft(payload) {
  const actor = transactionDraftActor_(payload);
  const record = transactionDraftOwned_(payload, actor, payload.draftId);
  let draftData;
  try {
    draftData = JSON.parse(String(record.DRAFT_DATA || "{}"));
  } catch (error) {
    throw new Error("This draft contains invalid saved data and cannot be continued.");
  }
  return {
    success: true,
    draft: {
      draftId: String(record.DRAFT_ID),
      module: String(record.MODULE),
      draftName: String(record.DRAFT_NAME || "Untitled Draft"),
      draftData: draftData,
      updatedAt: record.UPDATED_AT
    }
  };
}

function deleteTransactionDraft(payload) {
  const actor = transactionDraftActor_(payload);
  const record = transactionDraftOwned_(payload, actor, payload.draftId);
  const sheet = transactionDraftSheet_();
  sheet.getRange(record._row, 8).setValue("DELETED");
  sheet.getRange(record._row, 10).setValue(new Date());
  return { success: true, draftId: String(record.DRAFT_ID), message: "Draft deleted." };
}
