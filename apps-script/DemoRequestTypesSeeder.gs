/**
 * LOGIS-TECH SYSTEM — DEMO REIMBURSEMENT / REQUEST FOR PAYMENT SEED
 *
 * Run once in DEMO mode after setupRequestCenterDatabase().
 * Adds illustrative records to DEMO GEMCOR only. Never writes to LIVE.
 * Existing Cash Advance and Liquidation sample data is not changed.
 */
function seedDemoReimbursementAndPaymentRequests() {
  const props = PropertiesService.getScriptProperties();
  const marker = "LOGISTECH_DEMO_REQUEST_TYPES_SEEDED_V1";
  if (typeof getDatabaseEnvironment_ !== "function" || getDatabaseEnvironment_() !== "DEMO") {
    throw new Error("BLOCKED: Switch the global environment to DEMO before seeding sample request records.");
  }
  const demoId = String(CONFIG.DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID || "");
  if (!demoId || String(getOperationalDatabaseId_("GREENMETAL") || "") !== demoId) {
    throw new Error("BLOCKED: Active GEMCOR database is not the configured DEMO database.");
  }
  if (props.getProperty(marker)) {
    throw new Error("DEMO request-type samples already seeded: " + props.getProperty(marker));
  }

  const users = SpreadsheetApp.openById(getUsersSpreadsheetId_()).getSheetByName("USERS");
  if (!users) throw new Error("DEMO USERS sheet is missing.");
  const userValues = users.getDataRange().getValues();
  const userHeaders = userValues[0].map(v => String(v || "").trim().toUpperCase());
  const col = name => userHeaders.indexOf(name);
  const admin = userValues.slice(1).find(row =>
    String(row[col("ROLE")] || "").trim().toUpperCase() === "ADMIN" &&
    String(row[col("USER_ID")] || "").trim()
  );
  if (!admin) throw new Error("No DEMO ADMIN account was found in the DEMO USERS database.");

  const userId = String(admin[col("USER_ID")]);
  const username = String(admin[col("USERNAME")] || "DEMO ADMIN");
  const name = String(admin[col("FULL_NAME")] || username);
  const email = String(admin[col("EMAIL")] || "");
  const ss = SpreadsheetApp.openById(demoId);
  const reimbursementSheet = ss.getSheetByName(CONFIG.SHEETS.REIMBURSEMENTS_MASTER);
  const paymentSheet = ss.getSheetByName(CONFIG.SHEETS.REQUEST_FOR_PAYMENT_MASTER);
  if (!reimbursementSheet || !paymentSheet) {
    throw new Error("Missing new request sheets. Run setupRequestCenterDatabase() in DEMO mode first.");
  }

  const now = new Date();
  const ago = days => new Date(now.getTime() - days * 86400000);
  const reimbursementSamples = [
    { days: 8, category: "Transportation", payee: name, amount: 1850, purpose: "Local transportation for site coordination and document delivery.", status: "SUBMITTED" },
    { days: 7, category: "Meals", payee: name, amount: 960, purpose: "Meals during approved off-site coordination activity.", status: "APPROVED", approved: 960 },
    { days: 5, category: "Supplies", payee: name, amount: 2475, purpose: "Small office and project consumables purchased personally for urgent use.", status: "FOR PAYMENT", approved: 2475 },
    { days: 3, category: "Repairs and Maintenance", payee: name, amount: 3200, purpose: "Minor repair expense paid personally and supported by official receipt.", status: "DEPOSITED", approved: 3200, paymentDays: 1, paymentRef: "DEMO-DEP-2026-0041" },
    { days: 2, category: "Transportation", payee: name, amount: 1250, purpose: "Additional delivery and project site travel expense.", status: "DEPOSITED", approved: 1250, paymentDays: 1, paymentRef: "DEMO-DEP-2026-0042" }
  ];
  const paymentSamples = [
    { days: 9, payee: "Northline Industrial Supply", tin: "000-123-456-000", nature: "Materials / Supplies", invoice: "NIS-INV-26091", amount: 18450, urgency: "Regular", purpose: "Supply of electrical and installation consumables for approved project work.", status: "SUBMITTED" },
    { days: 8, payee: "PrimeVolt Technical Services", tin: "000-234-567-000", nature: "Professional / Technical Services", invoice: "PV-BILL-1182", amount: 32500, urgency: "Urgent", purpose: "Technical service and testing support for project commissioning.", status: "FOR APPROVAL" },
    { days: 6, payee: "Metro Haulage Services", tin: "000-345-678-000", nature: "Transportation / Delivery", invoice: "MHS-DR-9081", amount: 12800, urgency: "Regular", purpose: "Third-party hauling and delivery service for company materials.", status: "APPROVED", approved: 12800 },
    { days: 4, payee: "Brightline Equipment Repair", tin: "000-456-789-000", nature: "Repairs and Maintenance", invoice: "BER-26044", amount: 8750, urgency: "Urgent", purpose: "Repair and preventive maintenance of operating equipment.", status: "FOR ACCOUNTING", approved: 8750 },
    { days: 3, payee: "Apex Manpower Services", tin: "000-567-890-000", nature: "Subcontractor", invoice: "AMS-BILL-2026-77", amount: 56200, urgency: "Regular", purpose: "Contracted manpower service for approved project scope.", status: "PROCESSING", approved: 56200 },
    { days: 2, payee: "Citywide Utilities", tin: "000-678-901-000", nature: "Utilities", invoice: "CWU-DEC-2026", amount: 14900, urgency: "Emergency", purpose: "Time-sensitive utility payment to avoid service interruption.", status: "FOR PAYMENT", approved: 14900 },
    { days: 1, payee: "Delta Project Contractors", tin: "000-789-012-000", nature: "Subcontractor", invoice: "DPC-PB-2026-19", amount: 41800, urgency: "Regular", purpose: "Progress billing for completed subcontracted work.", status: "PAID", approved: 41800, paymentDays: 0, paymentRef: "DEMO-PAY-2026-0068" }
  ];

  const reimbursementExisting = reimbursementSheet.getDataRange().getDisplayValues().slice(1).some(row => row.join(" ").includes("DEMO SAMPLE V1:"));
  const paymentExisting = paymentSheet.getDataRange().getDisplayValues().slice(1).some(row => row.join(" ").includes("DEMO SAMPLE V1:"));
  if (reimbursementExisting || paymentExisting) throw new Error("DEMO sample rows already exist (or a prior run was partial). Inspect both new sheets before attempting another seed.");

  const appendByHeaders = (sheet, record) => {
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].map(v => String(v || "").trim());
    sheet.appendRow(headers.map(h => record[h] !== undefined ? record[h] : ""));
  };

  const rmbNumbers = reimbursementSamples.map(() => nextReimbursementNumber_("GREENMETAL", now));
  const rfpNumbers = paymentSamples.map(() => nextPaymentRequestNumber_("GREENMETAL", now));
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    reimbursementSamples.forEach((x, i) => {
      const date = ago(x.days);
      appendByHeaders(reimbursementSheet, {
        REIMBURSEMENT_ID: Utilities.getUuid(), REIMBURSEMENT_NO: rmbNumbers[i],
        REQUEST_DATE: date, REQUESTOR_USER_ID: userId, REQUESTOR_NAME: name,
        REQUESTOR_EMAIL: email, COMPANY: "GREENMETAL", DEPARTMENT: "Logistics",
        EXPENSE_DATE: date, EXPENSE_CATEGORY: x.category, PAYEE_CLAIMANT: x.payee,
        AMOUNT: x.amount, PROJECT_CLASS: "DEMO OPERATIONS", SO_NUMBER: "",
        DETAILS_PURPOSE: "DEMO SAMPLE V1: " + x.purpose, APPROVING_HEAD: "DEMO Department Head",
        STATUS: x.status, APPROVED_AMOUNT: x.approved || "",
        APPROVED_DATE: x.approved ? date : "", PAYMENT_DATE: x.paymentDays !== undefined ? ago(x.paymentDays) : "",
        DEPOSIT_REFERENCE: x.paymentRef || "", CREATED_AT: date, UPDATED_AT: now
      });
    });
    paymentSamples.forEach((x, i) => {
      const date = ago(x.days);
      appendByHeaders(paymentSheet, {
        PAYMENT_REQUEST_ID: Utilities.getUuid(), PAYMENT_REQUEST_NO: rfpNumbers[i],
        REQUEST_DATE: date, REQUESTOR_USER_ID: userId, REQUESTOR_NAME: name,
        REQUESTOR_EMAIL: email, COMPANY: "GREENMETAL", DEPARTMENT: "Logistics",
        SUPPLIER_PAYEE: x.payee, SUPPLIER_TIN: x.tin, PAYMENT_NATURE: x.nature,
        INVOICE_BILLING_NO: x.invoice, PO_CONTRACT_REFERENCE: "",
        AMOUNT: x.amount, DATE_NEEDED: ago(Math.max(0, x.days - 1)),
        URGENCY: x.urgency, PROJECT_CLASS: "DEMO OPERATIONS", SO_NUMBER: "",
        CLIENT_NAME: "", DETAILS_PURPOSE: "DEMO SAMPLE V1: " + x.purpose, APPROVING_HEAD: "DEMO Department Head",
        STATUS: x.status, APPROVED_AMOUNT: x.approved || "",
        APPROVED_DATE: x.approved ? date : "", PAYMENT_DATE: x.paymentDays !== undefined ? ago(x.paymentDays) : "",
        PAYMENT_REFERENCE: x.paymentRef || "", CREATED_AT: date, UPDATED_AT: now
      });
    });
    if (typeof touchSyncVersion === "function") touchSyncVersion();
    const result = { success: true, environment: "DEMO", reimbursementRows: reimbursementSamples.length,
      paymentRequestRows: paymentSamples.length, reimbursementNumbers: rmbNumbers,
      paymentRequestNumbers: rfpNumbers, seededAt: Utilities.formatDate(now, CONFIG.TIMEZONE || "Asia/Manila", "yyyy-MM-dd HH:mm:ss") };
    props.setProperty(marker, JSON.stringify(result));
    Logger.log(JSON.stringify(result, null, 2));
    return result;
  } finally {
    lock.releaseLock();
  }
}
