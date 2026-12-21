/* =========================================================
   LOGIS-TECH SYSTEM — REQUEST CENTER API
   Server-side session, company and role validation is required
   for every operation. Attachments are stored in the configured
   Request Center Drive folder and indexed in REQUEST_ATTACHMENTS.
========================================================= */

const RC_ALLOWED_ROLES_ = ["ADMIN","SALES","LOGISTICS","FINANCE","PAYMENT","PRODUCTION","ACCOUNTING"];

function rcActor_(payload, roles) {
  const auth = authorizeRole_(payload, roles || RC_ALLOWED_ROLES_);
  return {
    userId: auth.userId,
    username: auth.username,
    role: auth.role,
    name: String(auth.fullName || auth.username),
    email: String(auth.email || ""),
    company: auth.company,
    companyAccess: auth.companyAccess || []
  };
}

function rcCompany_(company, actor) {
  const value = String(company || actor.company || "").trim().toUpperCase();
  if (!["GREENMETAL","GREENLIGHT"].includes(value)) throw new Error("Select a valid company.");
  const access = Array.isArray(actor.companyAccess) ? actor.companyAccess : [];
  if (access.indexOf(value) < 0) throw new Error("You are not authorized to submit or view records for " + value + ".");
  return value;
}

function rcDb_(company) {
  const id = getOperationalDatabaseId_(company);
  return getSpreadsheetHandle_(id);
}

// Return only operational databases configured for the active global environment.
// DEMO currently supports GEMCOR only; never let an unavailable GPI database
// abort a combined Request Center read for an account with BOTH company access.
function rcAvailableCompanies_(actor) {
  const access = Array.isArray(actor.companyAccess) && actor.companyAccess.length
    ? actor.companyAccess
    : [actor.company];
  const environment = typeof getDatabaseEnvironment_ === "function"
    ? String(getDatabaseEnvironment_()).toUpperCase()
    : "LIVE";
  return access.map(c => String(c || "").trim().toUpperCase())
    .filter((c, i, all) => ["GREENMETAL", "GREENLIGHT"].includes(c) && all.indexOf(c) === i)
    .filter(c => environment !== "DEMO" || c === "GREENMETAL");
}

function rcRows_(sheet) {
  if (!sheet) throw new Error("Request Center database sheet is missing. Run setupRequestCenterDatabase() in Apps Script, then reload.");
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(v => String(v || "").trim());
  if (!headers.some(Boolean)) throw new Error("Request Center database sheet has no headers. Run setupRequestCenterDatabase() and check the sheet header row.");
  return values.slice(1).filter(row => row.some(v => v !== "" && v !== null))
    .map(row => rowToObject(headers, row));
}

// Read a Request Center sheet by its configured name. If the tab is missing,
// create it with the canonical headers; existing tabs and records are untouched.
function rcRowsByName_(spreadsheet, sheetName) {
  let sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) {
    const schema = typeof REQUEST_CENTER_HEADERS_ !== "undefined"
      ? REQUEST_CENTER_HEADERS_[sheetName]
      : null;
    if (!schema || !schema.length) {
      throw new Error("Missing Request Center sheet '" + sheetName + "' and no header schema is configured. Run setupRequestCenterDatabase() and verify RequestCenterDatabase.gs.");
    }
    sheet = spreadsheet.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, schema.length).setValues([schema]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, schema.length).setFontWeight("bold");
  }
  return rcRows_(sheet);
}

function rcAppend_(ss, sheetName, record) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) throw new Error("Missing database sheet: " + sheetName);
  const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getValues()[0].map(String);
  sheet.appendRow(headers.map(h => record[h] !== undefined ? record[h] : ""));
}

function rcUploadFiles_(files, company, documentNo, actor, link) {
  files = Array.isArray(files) ? files : [];
  if (!files.length) return [];
  const rootId = getDriveFolderId_("REQUEST_CENTER");
  if (!rootId) throw new Error("Request Center attachment folder is not configured.");
  const root = DriveApp.getFolderById(rootId);
  const year = Utilities.formatDate(new Date(), CONFIG.TIMEZONE || "Asia/Manila", "yyyy");
  const companyFolder = getOrCreateFolder(root, company);
  const yearFolder = getOrCreateFolder(companyFolder, year);
  const documentFolder = getOrCreateFolder(yearFolder, documentNo);
  const saved = [];
  files.forEach(file => {
    const name = String(file.name || "attachment").replace(/[\\/:*?"<>|]/g, "_");
    const mime = String(file.mimeType || "application/octet-stream");
    const data = String(file.base64 || "");
    if (!data) throw new Error("An attachment is missing file data: " + name);
    const bytes = Utilities.base64Decode(data);
    if (bytes.length > 5 * 1024 * 1024) throw new Error(name + " exceeds the 5 MB per-file limit.");
    if (!(mime.indexOf("image/") === 0 || mime === "application/pdf")) {
      throw new Error("Only image and PDF attachments are accepted.");
    }
    const blob = Utilities.newBlob(bytes, mime, name);
    const driveFile = documentFolder.createFile(blob);
    const attachmentNo = nextAttachmentNumber_(company, new Date());
    const attachmentId = Utilities.getUuid();
    const row = {
      ATTACHMENT_ID: attachmentId, ATTACHMENT_NO: attachmentNo,
      REQUEST_ID: link.requestId || "", REQUEST_NO: link.requestNo || "",
      LIQUIDATION_ID: link.liquidationId || "", LIQUIDATION_NO: link.liquidationNo || "",
      COMPANY: company, DOCUMENT_TYPE: link.documentType || "SUPPORTING_DOCUMENT",
      FILE_NAME: name, DRIVE_FILE_ID: driveFile.getId(), FILE_URL: driveFile.getUrl(),
      MIME_TYPE: mime, FILE_SIZE: bytes.length, UPLOADED_BY: actor.userId,
      UPLOADER_NAME: actor.name, UPLOADED_AT: new Date(), STATUS: "ACTIVE"
    };
    rcAppend_(rcDb_(company), CONFIG.SHEETS.REQUEST_ATTACHMENTS, row);
    saved.push({ attachmentNo: attachmentNo, fileName: name, url: driveFile.getUrl() });
  });
  return saved;
}

function requestCenterSubmitRfp(payload) {
  const actor = rcActor_(payload);
  const company = rcCompany_(payload.company, actor);
  const required = ["department","type","requestType","payee","amount","dateNeeded","approvingHead","purpose","projectClass"];
  required.forEach(k => { if (String(payload[k] || "").trim() === "") throw new Error("Please complete " + k + "."); });
  const amount = Number(payload.amount);
  if (!isFinite(amount) || amount <= 0) throw new Error("Enter an amount greater than zero.");
  const ss = rcDb_(company);
  const now = new Date();
  const requestNo = nextRequestNumber_(company, now);
  const requestId = Utilities.getUuid();
  const record = {
    REQUEST_ID: requestId, REQUEST_NO: requestNo, REQUEST_DATE: now,
    REQUESTOR_USER_ID: actor.userId, REQUESTOR_NAME: actor.name,
    REQUESTOR_EMAIL: actor.email, COMPANY: company,
    DEPARTMENT: String(payload.department).trim(),
    REQUEST_TYPE: String(payload.type).trim(),
    TYPE_OF_REQUEST: String(payload.requestType).trim(),
    SUPPLIER_PAYEE: String(payload.payee).trim(), AMOUNT: amount,
    DETAILS_PURPOSE: String(payload.purpose).trim(),
    SO_NUMBER: String(payload.salesOrder || "").trim(),
    CLIENT_NAME: String(payload.clientName || "").trim(),
    PROJECT_CLASS: String(payload.projectClass).trim(),
    DATE_NEEDED: payload.dateNeeded, APPROVING_HEAD: String(payload.approvingHead).trim(),
    STATUS: "SUBMITTED", APPROVED_AMOUNT: "", APPROVED_DATE: "",
    RELEASED_DATE: "", CREATED_AT: now, UPDATED_AT: now
  };
  rcAppend_(ss, CONFIG.SHEETS.REQUESTS_MASTER, record);
  let attachments = [], attachmentWarning = "";
  try {
    attachments = rcUploadFiles_(payload.files, company, requestNo, actor, {
      requestId: requestId, requestNo: requestNo, documentType: "RFP_SUPPORTING_DOCUMENT"
    });
  } catch (uploadError) {
    attachmentWarning = uploadError.message || String(uploadError);
  }
  return { success: true, message: attachmentWarning
    ? "Request " + requestNo + " was saved, but an attachment could not be uploaded: " + attachmentWarning
    : "Request submitted successfully.", requestId: requestId, requestNo: requestNo,
    attachments: attachments, attachmentWarning: attachmentWarning };
}


/* Dedicated Reimbursement and Request for Payment workflows.
   These are stored separately from Cash Advance / Liquidation records. */
function requestCenterSubmitReimbursement(payload) {
  const actor = rcActor_(payload);
  const company = rcCompany_(payload.company, actor);
  const required = ["department","expenseDate","expenseCategory","amount","purpose","approvingHead"];
  required.forEach(k => { if (String(payload[k] || "").trim() === "") throw new Error("Please complete " + k + "."); });
  const amount = Number(payload.amount);
  if (!isFinite(amount) || amount <= 0) throw new Error("Enter a reimbursement amount greater than zero.");
  const ss = rcDb_(company), now = new Date();
  const reimbursementNo = nextReimbursementNumber_(company, now);
  const reimbursementId = Utilities.getUuid();
  rcAppend_(ss, CONFIG.SHEETS.REIMBURSEMENTS_MASTER, {
    REIMBURSEMENT_ID: reimbursementId, REIMBURSEMENT_NO: reimbursementNo,
    REQUEST_DATE: now, REQUESTOR_USER_ID: actor.userId, REQUESTOR_NAME: actor.name,
    REQUESTOR_EMAIL: actor.email, COMPANY: company, DEPARTMENT: String(payload.department).trim(),
    EXPENSE_DATE: payload.expenseDate, EXPENSE_CATEGORY: String(payload.expenseCategory).trim(),
    PAYEE_CLAIMANT: String(payload.payee || actor.name).trim(), AMOUNT: amount,
    PROJECT_CLASS: String(payload.projectClass || "").trim(), SO_NUMBER: String(payload.salesOrder || "").trim(),
    DETAILS_PURPOSE: String(payload.purpose).trim(), APPROVING_HEAD: String(payload.approvingHead).trim(),
    STATUS: "SUBMITTED", APPROVED_AMOUNT: "", APPROVED_DATE: "", PAYMENT_DATE: "",
    DEPOSIT_REFERENCE: "", CREATED_AT: now, UPDATED_AT: now
  });
  let attachments = [], attachmentWarning = "";
  try { attachments = rcUploadFiles_(payload.files, company, reimbursementNo, actor, {
    requestId: reimbursementId, requestNo: reimbursementNo, documentType: "REIMBURSEMENT_RECEIPT"
  }); } catch (e) { attachmentWarning = e.message || String(e); }
  return { success: true, reimbursementId: reimbursementId, requestNo: reimbursementNo,
    message: attachmentWarning ? "Reimbursement saved, but an attachment upload failed: " + attachmentWarning : "Reimbursement submitted successfully.",
    attachments: attachments, attachmentWarning: attachmentWarning };
}

function requestCenterSubmitPaymentRequest(payload) {
  const actor = rcActor_(payload);
  const company = rcCompany_(payload.company, actor);
  const required = ["department","payee","paymentNature","amount","dateNeeded","urgency","purpose","approvingHead"];
  required.forEach(k => { if (String(payload[k] || "").trim() === "") throw new Error("Please complete " + k + "."); });
  const amount = Number(payload.amount);
  if (!isFinite(amount) || amount <= 0) throw new Error("Enter a payment request amount greater than zero.");
  const ss = rcDb_(company), now = new Date();
  const requestNo = nextPaymentRequestNumber_(company, now);
  const requestId = Utilities.getUuid();
  rcAppend_(ss, CONFIG.SHEETS.REQUEST_FOR_PAYMENT_MASTER, {
    PAYMENT_REQUEST_ID: requestId, PAYMENT_REQUEST_NO: requestNo, REQUEST_DATE: now,
    REQUESTOR_USER_ID: actor.userId, REQUESTOR_NAME: actor.name, REQUESTOR_EMAIL: actor.email,
    COMPANY: company, DEPARTMENT: String(payload.department).trim(),
    SUPPLIER_PAYEE: String(payload.payee).trim(), SUPPLIER_TIN: String(payload.supplierTin || "").trim(),
    PAYMENT_NATURE: String(payload.paymentNature).trim(), INVOICE_BILLING_NO: String(payload.invoiceBillingNo || "").trim(),
    PO_CONTRACT_REFERENCE: String(payload.poContractReference || "").trim(), AMOUNT: amount,
    DATE_NEEDED: payload.dateNeeded, URGENCY: String(payload.urgency).trim(),
    PROJECT_CLASS: String(payload.projectClass || "").trim(), SO_NUMBER: String(payload.salesOrder || "").trim(),
    CLIENT_NAME: String(payload.clientName || "").trim(), DETAILS_PURPOSE: String(payload.purpose).trim(),
    APPROVING_HEAD: String(payload.approvingHead).trim(), STATUS: "SUBMITTED",
    APPROVED_AMOUNT: "", APPROVED_DATE: "", PAYMENT_DATE: "", PAYMENT_REFERENCE: "",
    CREATED_AT: now, UPDATED_AT: now
  });
  let attachments = [], attachmentWarning = "";
  try { attachments = rcUploadFiles_(payload.files, company, requestNo, actor, {
    requestId: requestId, requestNo: requestNo, documentType: "PAYMENT_REQUEST_SUPPORT"
  }); } catch (e) { attachmentWarning = e.message || String(e); }
  return { success: true, requestId: requestId, requestNo: requestNo,
    message: attachmentWarning ? "Payment request saved, but an attachment upload failed: " + attachmentWarning : "Request for Payment submitted successfully.",
    attachments: attachments, attachmentWarning: attachmentWarning };
}

function requestCenterGetMyRequests(payload) {
  const actor = rcActor_(payload);
  const companies = rcAvailableCompanies_(actor);
  let records = [];
  companies.forEach(company => {
    rcRowsByName_(rcDb_(company), CONFIG.SHEETS.REQUESTS_MASTER)
      .filter(r => String(r.REQUESTOR_USER_ID) === actor.userId)
      .forEach(r => records.push(r));
    rcRowsByName_(rcDb_(company), CONFIG.SHEETS.LIQUIDATION_MASTER)
      .filter(r => String(r.REQUESTOR_USER_ID) === actor.userId)
      .forEach(r => records.push(Object.assign({}, r, { REQUEST_NO: r.LIQUIDATION_NO, REQUEST_DATE: r.LIQUIDATION_DATE, REQUEST_TYPE: "LIQUIDATION", AMOUNT: r.TOTAL_EXPENSES })));
    rcRowsByName_(rcDb_(company), CONFIG.SHEETS.REIMBURSEMENTS_MASTER)
      .filter(r => String(r.REQUESTOR_USER_ID) === actor.userId)
      .forEach(r => records.push(Object.assign({}, r, { REQUEST_NO: r.REIMBURSEMENT_NO, REQUEST_TYPE: "REIMBURSEMENT" })));
    rcRowsByName_(rcDb_(company), CONFIG.SHEETS.REQUEST_FOR_PAYMENT_MASTER)
      .filter(r => String(r.REQUESTOR_USER_ID) === actor.userId)
      .forEach(r => records.push(Object.assign({}, r, { REQUEST_NO: r.PAYMENT_REQUEST_NO, REQUEST_TYPE: "REQUEST FOR PAYMENT" })));
  });
  records.sort((a,b) => new Date(b.REQUEST_DATE || b.CREATED_AT || 0) - new Date(a.REQUEST_DATE || a.CREATED_AT || 0));
  return { success: true, records: records };
}

function requestCenterGetCashAdvances(payload) {
  const actor = rcActor_(payload);
  const companies = rcAvailableCompanies_(actor);
  let advances = [];
  companies.forEach(company => {
    const ss = rcDb_(company);
    const requests = rcRowsByName_(ss, CONFIG.SHEETS.REQUESTS_MASTER);
    const liquidations = rcRowsByName_(ss, CONFIG.SHEETS.LIQUIDATION_MASTER);
    const liquidatedByRequest = Object.create(null);
    liquidations.forEach(l => {
      if (["REJECTED","CANCELLED"].includes(String(l.STATUS || "").toUpperCase())) return;
      const id = String(l.REQUEST_ID || "");
      if (id) liquidatedByRequest[id] = (liquidatedByRequest[id] || 0) + Number(l.TOTAL_EXPENSES || 0);
    });
    requests.forEach(r => {
      if (String(r.REQUESTOR_USER_ID) !== actor.userId ||
          String(r.REQUEST_TYPE || "").toUpperCase() !== "CASH ADVANCE (CA)" ||
          !r.RELEASED_DATE || !(Number(r.APPROVED_AMOUNT) > 0)) return;
      const used = liquidatedByRequest[String(r.REQUEST_ID)] || 0;
      const approved = Number(r.APPROVED_AMOUNT) || 0;
      const remaining = Math.max(0, approved - used);
      if (remaining > 0) advances.push({
        requestId: r.REQUEST_ID, requestNo: r.REQUEST_NO, company: company,
        date: r.RELEASED_DATE, approvedAmount: approved, liquidatedAmount: used,
        remainingBalance: remaining, purpose: r.DETAILS_PURPOSE || r.SUPPLIER_PAYEE || "Cash Advance"
      });
    });
  });
  return { success: true, advances: advances };
}

function requestCenterSubmitLiquidation(payload) {
  const actor = rcActor_(payload);
  const company = rcCompany_(payload.company, actor);
  const ss = rcDb_(company);
  const requestId = String(payload.requestId || "").trim();
  const request = rcRowsByName_(ss, CONFIG.SHEETS.REQUESTS_MASTER)
    .find(r => String(r.REQUEST_ID) === requestId);
  if (!request || String(request.REQUESTOR_USER_ID) !== actor.userId ||
      String(request.REQUEST_TYPE || "").toUpperCase() !== "CASH ADVANCE (CA)" ||
      !request.RELEASED_DATE || !(Number(request.APPROVED_AMOUNT) > 0)) {
    throw new Error("This cash advance is not available for liquidation under your account.");
  }
  const prior = rcRowsByName_(ss, CONFIG.SHEETS.LIQUIDATION_MASTER)
    .filter(r => String(r.REQUEST_ID) === requestId && !["REJECTED","CANCELLED"].includes(String(r.STATUS).toUpperCase()))
    .reduce((sum,r) => sum + Number(r.TOTAL_EXPENSES || 0), 0);
  const remaining = Math.max(0, Number(request.APPROVED_AMOUNT) - prior);
  const expenses = Array.isArray(payload.expenses) ? payload.expenses : [];
  if (!expenses.length) throw new Error("Add at least one expense.");
  let total = 0;
  expenses.forEach(e => {
    const amount = Number(e.amount);
    if (!String(e.description || "").trim() || !isFinite(amount) || amount <= 0) throw new Error("Each expense needs a description and an amount greater than zero.");
    total += amount;
  });
  if (remaining <= 0) throw new Error("This cash advance is already fully liquidated.");
  const now = new Date(), liquidationId = Utilities.getUuid();
  const liquidationNo = nextLiquidationNumber_(company, now);
  const cashReturned = Math.max(0, remaining - total);
  const excess = Math.max(0, total - remaining);
  rcAppend_(ss, CONFIG.SHEETS.LIQUIDATION_MASTER, {
    LIQUIDATION_ID: liquidationId, LIQUIDATION_NO: liquidationNo,
    REQUEST_ID: request.REQUEST_ID, REQUEST_NO: request.REQUEST_NO,
    REQUESTOR_USER_ID: actor.userId, REQUESTOR_NAME: actor.name,
    COMPANY: company, DEPARTMENT: request.DEPARTMENT,
    APPROVED_CA_AMOUNT: remaining, TOTAL_EXPENSES: total,
    CASH_RETURNED: cashReturned, EXCESS_AMOUNT: excess,
    LIQUIDATION_DATE: payload.liquidationDate || now,
    REMARKS: String(payload.remarks || ""), STATUS: "SUBMITTED",
    REVIEWED_BY: "", REVIEWED_AT: ""
  });
  expenses.forEach(e => rcAppend_(ss, CONFIG.SHEETS.LIQUIDATION_DETAILS, {
    EXPENSE_ID: nextExpenseNumber_(company, now), LIQUIDATION_ID: liquidationId,
    EXPENSE_DATE: e.date || "", RECEIPT_NO: String(e.receiptReference || ""),
    DESCRIPTION: String(e.description).trim(), AMOUNT: Number(e.amount), ATTACHMENT_NO: ""
  }));
  let attachments = [], attachmentWarning = "";
  try {
    attachments = rcUploadFiles_(payload.files, company, liquidationNo, actor, {
      requestId: request.REQUEST_ID, requestNo: request.REQUEST_NO,
      liquidationId: liquidationId, liquidationNo: liquidationNo,
      documentType: "LIQUIDATION_RECEIPT"
    });
  } catch (uploadError) {
    attachmentWarning = uploadError.message || String(uploadError);
  }
  return { success: true, message: attachmentWarning
    ? "Liquidation " + liquidationNo + " was saved, but an attachment could not be uploaded: " + attachmentWarning
    : "Liquidation submitted successfully.", liquidationNo: liquidationNo, attachments: attachments,
    attachmentWarning: attachmentWarning, totalExpenses: total, cashReturned: cashReturned, excessAmount: excess };
}

function requestCenterGetAccountingRequests(payload) {
  const actor = rcActor_(payload, ["ADMIN","ACCOUNTING"]);
  const companies = rcAvailableCompanies_(actor);
  let records = [];
  companies.forEach(company => {
    const ss = rcDb_(company);
    const requests = rcRowsByName_(ss, CONFIG.SHEETS.REQUESTS_MASTER);
    const liquidations = rcRowsByName_(ss, CONFIG.SHEETS.LIQUIDATION_MASTER);
    const liquidatedByRequest = Object.create(null);
    liquidations.forEach(l => {
      if (["REJECTED","CANCELLED"].includes(String(l.STATUS || "").toUpperCase())) return;
      const id = String(l.REQUEST_ID || "");
      if (id) liquidatedByRequest[id] = (liquidatedByRequest[id] || 0) + Number(l.TOTAL_EXPENSES || 0);
    });
    requests.forEach(r => {
      const isCA = String(r.REQUEST_TYPE || "").toUpperCase() === "CASH ADVANCE (CA)";
      const approved = Number(r.APPROVED_AMOUNT || 0);
      const liquidated = liquidatedByRequest[String(r.REQUEST_ID)] || 0;
      const remaining = isCA && String(r.RELEASED_DATE || "") ? Math.max(0, approved - liquidated) : 0;
      let settlementStatus = "";
      if (isCA && String(r.RELEASED_DATE || "")) settlementStatus = remaining <= 0 ? "LIQUIDATED" : liquidated > 0 ? "PARTIALLY LIQUIDATED" : "UNLIQUIDATED";
      records.push({
        requestNo:r.REQUEST_NO, date:r.REQUEST_DATE, requestor:r.REQUESTOR_NAME,
        amount:r.AMOUNT, approvedAmount:approved, liquidatedAmount:liquidated,
        remainingBalance:remaining, settlementStatus:settlementStatus,
        details:r.DETAILS_PURPOSE, salesOrder:r.SO_NUMBER,
        projectClass:r.PROJECT_CLASS, department:r.DEPARTMENT, company:r.COMPANY,
        type:r.REQUEST_TYPE, status:r.STATUS, requestId:r.REQUEST_ID, recordType:"REQUEST"
      });
    });
    rcRowsByName_(ss, CONFIG.SHEETS.REIMBURSEMENTS_MASTER).forEach(r => records.push({
      requestNo:r.REIMBURSEMENT_NO, date:r.REQUEST_DATE, requestor:r.REQUESTOR_NAME,
      amount:r.AMOUNT, approvedAmount:r.APPROVED_AMOUNT, liquidatedAmount:0, remainingBalance:0,
      settlementStatus:"", details:r.DETAILS_PURPOSE, salesOrder:r.SO_NUMBER, projectClass:r.PROJECT_CLASS,
      department:r.DEPARTMENT, company:r.COMPANY, type:"REIMBURSEMENT", status:r.STATUS,
      requestId:r.REIMBURSEMENT_ID, recordType:"REIMBURSEMENT", paymentDate:r.PAYMENT_DATE,
      paymentReference:r.DEPOSIT_REFERENCE, payee:r.PAYEE_CLAIMANT, expenseCategory:r.EXPENSE_CATEGORY
    }));
    rcRowsByName_(ss, CONFIG.SHEETS.REQUEST_FOR_PAYMENT_MASTER).forEach(r => records.push({
      requestNo:r.PAYMENT_REQUEST_NO, date:r.REQUEST_DATE, requestor:r.REQUESTOR_NAME,
      amount:r.AMOUNT, approvedAmount:r.APPROVED_AMOUNT, liquidatedAmount:0, remainingBalance:0,
      settlementStatus:"", details:r.DETAILS_PURPOSE, salesOrder:r.SO_NUMBER, projectClass:r.PROJECT_CLASS,
      department:r.DEPARTMENT, company:r.COMPANY, type:"REQUEST FOR PAYMENT", status:r.STATUS,
      requestId:r.PAYMENT_REQUEST_ID, recordType:"REQUEST_FOR_PAYMENT", paymentDate:r.PAYMENT_DATE,
      paymentReference:r.PAYMENT_REFERENCE, payee:r.SUPPLIER_PAYEE, paymentNature:r.PAYMENT_NATURE
    }));
    liquidations.forEach(r => records.push({
      requestNo:r.LIQUIDATION_NO, parentRequestNo:r.REQUEST_NO, date:r.LIQUIDATION_DATE,
      requestor:r.REQUESTOR_NAME, amount:r.TOTAL_EXPENSES, approvedAmount:r.APPROVED_CA_AMOUNT,
      liquidatedAmount:r.TOTAL_EXPENSES, remainingBalance:0, settlementStatus:"LIQUIDATION RECORD",
      details:"Liquidation for " + r.REQUEST_NO, salesOrder:"", projectClass:"",
      department:r.DEPARTMENT, company:r.COMPANY, type:"LIQUIDATION",
      status:r.STATUS, requestId:r.LIQUIDATION_ID, recordType:"LIQUIDATION"
    }));
  });
  records.sort((a,b) => new Date(b.date || 0) - new Date(a.date || 0));
  return { success: true, records: records };
}

function requestCenterUpdateStatus(payload) {
  const actor = rcActor_(payload, ["ADMIN","ACCOUNTING"]);
  const company = rcCompany_(payload.company, actor);
  const requestNo = String(payload.requestNo || "").trim();
  const recordType = String(payload.recordType || "REQUEST").toUpperCase();
  const status = String(payload.status || "").trim().toUpperCase();
  const allowed = ["SUBMITTED","FOR APPROVAL","FOR ACCOUNTING","PROCESSING","FOR PAYMENT","COMPLETED","PAID","DEPOSITED","RETURNED","REJECTED","APPROVED","RELEASED","CANCELLED"];
  if (!requestNo || allowed.indexOf(status) < 0) throw new Error("Invalid record number or status.");
  const ss = rcDb_(company);
  const recordConfig = {
    LIQUIDATION: { sheet: CONFIG.SHEETS.LIQUIDATION_MASTER, number: "LIQUIDATION_NO" },
    REIMBURSEMENT: { sheet: CONFIG.SHEETS.REIMBURSEMENTS_MASTER, number: "REIMBURSEMENT_NO" },
    REQUEST_FOR_PAYMENT: { sheet: CONFIG.SHEETS.REQUEST_FOR_PAYMENT_MASTER, number: "PAYMENT_REQUEST_NO" },
    REQUEST: { sheet: CONFIG.SHEETS.REQUESTS_MASTER, number: "REQUEST_NO" }
  }[recordType];
  if (!recordConfig) throw new Error("Unsupported Request Center record type.");
  const isLiq = recordType === "LIQUIDATION";
  const sheetName = recordConfig.sheet;
  const numberHeader = recordConfig.number;
  const sh = ss.getSheetByName(sheetName);
  if (!sh) throw new Error("Missing database sheet: " + sheetName + ". Run setupRequestCenterDatabase() before updating records.");
  const values = sh.getDataRange().getValues();
  if (!values.length || !values[0].length) throw new Error("Database sheet has no header row: " + sheetName);
  const headers = values[0].map(String);
  const numberCol = headers.indexOf(numberHeader);
  const rowIndex = values.findIndex((r,i) => i > 0 && String(r[numberCol]) === requestNo);
  if (rowIndex < 1) throw new Error("Record not found.");
  let approvedValue = Number(values[rowIndex][headers.indexOf("APPROVED_AMOUNT")] || 0);
  if (!isLiq && payload.approvedAmount !== undefined && payload.approvedAmount !== "") {
    const amount = Number(payload.approvedAmount);
    if (!isFinite(amount) || amount <= 0) throw new Error("Approved amount must be greater than zero.");
    approvedValue = amount;
    sh.getRange(rowIndex + 1, headers.indexOf("APPROVED_AMOUNT") + 1).setValue(amount);
  }
  if (["REIMBURSEMENT","REQUEST_FOR_PAYMENT"].includes(recordType) && status === "APPROVED" && approvedValue <= 0) {
    const requestedAmount = Number(values[rowIndex][headers.indexOf("AMOUNT")] || 0);
    if (!(requestedAmount > 0)) throw new Error("Requested amount is invalid.");
    approvedValue = requestedAmount;
    sh.getRange(rowIndex + 1, headers.indexOf("APPROVED_AMOUNT") + 1).setValue(approvedValue);
  }
  if (status === "DEPOSITED" && recordType !== "REIMBURSEMENT") throw new Error("Deposited status is only valid for reimbursements.");
  if (status === "PAID" && recordType !== "REQUEST_FOR_PAYMENT" && recordType !== "REQUEST") throw new Error("Paid status is only valid for payment requests.");
  if (["DEPOSITED","PAID"].includes(status) && ["REIMBURSEMENT","REQUEST_FOR_PAYMENT"].includes(recordType) &&
      (!(approvedValue > 0) || !values[rowIndex][headers.indexOf("APPROVED_DATE")])) {
    throw new Error("This request must be approved before it can be marked as paid or deposited.");
  }
  if (["FOR PAYMENT","FOR ACCOUNTING","PROCESSING"].includes(status) &&
      ["REIMBURSEMENT","REQUEST_FOR_PAYMENT"].includes(recordType) &&
      !values[rowIndex][headers.indexOf("APPROVED_DATE")] && status !== "FOR ACCOUNTING") {
    throw new Error("Approve this request before moving it to payment processing.");
  }
  if (["FOR ACCOUNTING","PROCESSING","FOR PAYMENT"].includes(status) &&
      recordType === "REQUEST_FOR_PAYMENT" &&
      !values[rowIndex][headers.indexOf("APPROVED_DATE")]) {
    throw new Error("Approve this supplier payment request before Accounting processing.");
  }
  if (status === "PAID" && recordType !== "REQUEST_FOR_PAYMENT" && recordType !== "REQUEST") throw new Error("Paid status is only valid for payment requests.");
  const requestTypeIndex = headers.indexOf("REQUEST_TYPE");
  const isCashAdvance = !isLiq && requestTypeIndex >= 0 && String(values[rowIndex][requestTypeIndex]).toUpperCase() === "CASH ADVANCE (CA)";
  if (isCashAdvance && ["APPROVED","RELEASED"].includes(status) && approvedValue <= 0) {
    throw new Error("Enter the approved cash advance amount before approving or releasing this request.");
  }
  sh.getRange(rowIndex + 1, headers.indexOf("STATUS") + 1).setValue(status);
  if (headers.indexOf("UPDATED_AT") >= 0) sh.getRange(rowIndex + 1, headers.indexOf("UPDATED_AT") + 1).setValue(new Date());
  if (isLiq) {
    if (headers.indexOf("REVIEWED_BY") >= 0) sh.getRange(rowIndex + 1, headers.indexOf("REVIEWED_BY") + 1).setValue(actor.name);
    if (headers.indexOf("REVIEWED_AT") >= 0) sh.getRange(rowIndex + 1, headers.indexOf("REVIEWED_AT") + 1).setValue(new Date());
  } else {
    if (status === "APPROVED" && headers.indexOf("APPROVED_DATE") >= 0) sh.getRange(rowIndex + 1, headers.indexOf("APPROVED_DATE") + 1).setValue(new Date());
    if (status === "RELEASED" && headers.indexOf("RELEASED_DATE") >= 0) sh.getRange(rowIndex + 1, headers.indexOf("RELEASED_DATE") + 1).setValue(new Date());
    if ((status === "DEPOSITED" || status === "PAID") && headers.indexOf("PAYMENT_DATE") >= 0) sh.getRange(rowIndex + 1, headers.indexOf("PAYMENT_DATE") + 1).setValue(payload.paymentDate || new Date());
    const refHeader = recordType === "REIMBURSEMENT" ? "DEPOSIT_REFERENCE" : "PAYMENT_REFERENCE";
    if (payload.paymentReference && headers.indexOf(refHeader) >= 0) sh.getRange(rowIndex + 1, headers.indexOf(refHeader) + 1).setValue(String(payload.paymentReference).trim());
  }
  return { success:true, message:"Record status updated.", requestNo:requestNo, status:status };
}
