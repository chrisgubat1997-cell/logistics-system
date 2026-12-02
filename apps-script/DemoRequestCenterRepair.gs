/**
 * LOGIS-TECH SYSTEM — DEMO REQUEST CENTER OWNERSHIP REPAIR
 *
 * Links the seeded DEMO Request Center sample records to an actual
 * active DEMO USERS account so the personal "My Requests" workspace
 * can retrieve them. Only rows with the known DEMO seed number prefixes
 * and placeholder owner DEMO-SEED-USER are updated.
 *
 * Run once from Apps Script: repairDemoRequestCenterOwnership
 */
function repairDemoRequestCenterOwnership() {
  const props = PropertiesService.getScriptProperties();
  const markerKey = "LOGISTECH_DEMO_REQUEST_CENTER_OWNERSHIP_V1";
  if (typeof getDatabaseEnvironment_ !== "function" || getDatabaseEnvironment_() !== "DEMO") {
    throw new Error("BLOCKED: Switch the system to DEMO mode before repairing Request Center ownership.");
  }
  const demoDbId = String(CONFIG.DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID || "");
  if (!demoDbId || demoDbId !== String(getOperationalDatabaseId_("GREENMETAL") || "")) {
    throw new Error("BLOCKED: Active GEMCOR database does not match the configured DEMO database.");
  }
  if (props.getProperty(markerKey)) {
    throw new Error("Request Center ownership repair already completed: " + props.getProperty(markerKey));
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const usersSS = SpreadsheetApp.openById(getUsersSpreadsheetId_());
    const usersSheet = usersSS.getSheetByName("USERS");
    if (!usersSheet || usersSheet.getLastRow() < 2) throw new Error("DEMO USERS sheet has no active accounts.");
    const userValues = usersSheet.getDataRange().getValues();
    const userHeaders = userValues[0].map(v => String(v || "").trim().toUpperCase());
    const userIndex = {};
    userHeaders.forEach((h, i) => { if (h) userIndex[h] = i; });
    ["USER_ID", "USERNAME", "ROLE", "STATUS"].forEach(h => {
      if (userIndex[h] === undefined) throw new Error("DEMO USERS sheet is missing " + h + ".");
    });
    const activeUsers = userValues.slice(1).map(row => {
      const obj = {};
      userHeaders.forEach((h, i) => { if (h) obj[h] = row[i]; });
      return obj;
    }).filter(u => String(u.STATUS || "").trim().toUpperCase() === "ACTIVE");
    const owner = activeUsers.find(u => String(u.ROLE || "").trim().toUpperCase() === "ADMIN") || activeUsers[0];
    if (!owner || !String(owner.USER_ID || "").trim()) {
      throw new Error("No active DEMO account with a valid USER_ID was found.");
    }

    const ss = SpreadsheetApp.openById(demoDbId);
    const updateSheet = (sheetName, numberHeader, prefix, includeEmail) => {
      const sh = ss.getSheetByName(sheetName);
      if (!sh || sh.getLastRow() < 2) throw new Error("Missing or empty DEMO sheet: " + sheetName);
      const width = sh.getLastColumn();
      const headers = sh.getRange(1, 1, 1, width).getDisplayValues()[0].map(v => String(v || "").trim().toUpperCase());
      const col = {};
      headers.forEach((h, i) => { if (h) col[h] = i + 1; });
      [numberHeader, "REQUESTOR_USER_ID", "REQUESTOR_NAME"].forEach(h => {
        if (!col[h]) throw new Error(sheetName + " is missing " + h + ".");
      });
      if (includeEmail && !col.REQUESTOR_EMAIL) throw new Error(sheetName + " is missing REQUESTOR_EMAIL.");
      const rows = sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues();
      let matched = 0, updated = 0;
      rows.forEach((row, i) => {
        const number = String(row[col[numberHeader] - 1] || "").trim();
        const company = col.COMPANY ? String(row[col.COMPANY - 1] || "").trim().toUpperCase() : "GREENMETAL";
        const ownerId = String(row[col.REQUESTOR_USER_ID - 1] || "").trim();
        if (!number.startsWith(prefix) || company !== "GREENMETAL" || ownerId !== "DEMO-SEED-USER") return;
        matched++;
        const sheetRow = i + 2;
        sh.getRange(sheetRow, col.REQUESTOR_USER_ID).setValue(String(owner.USER_ID).trim());
        sh.getRange(sheetRow, col.REQUESTOR_NAME).setValue(String(owner.FULL_NAME || owner.USERNAME || "DEMO USER").trim());
        if (includeEmail) sh.getRange(sheetRow, col.REQUESTOR_EMAIL).setValue(String(owner.EMAIL || "").trim());
        updated++;
      });
      return { sheet: sheetName, matchedSeedRows: matched, updatedRows: updated };
    };

    const requests = updateSheet("REQUESTS_MASTER", "REQUEST_NO", "REQ-DEMO-", true);
    const liquidations = updateSheet("LIQUIDATION_MASTER", "LIQUIDATION_NO", "LIQ-DEMO-", false);
    if (requests.updatedRows < 1) {
      throw new Error("No seeded Request Center rows with DEMO-SEED-USER were found. No repair marker was written.");
    }
    if (typeof touchSyncVersion === "function") touchSyncVersion();
    const result = {
      success: true,
      environment: "DEMO",
      database: "DEMO GEMCOR",
      linkedDemoOwner: String(owner.USERNAME || owner.USER_ID),
      requestRecords: requests,
      liquidationRecords: liquidations,
      completedAt: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "Asia/Manila", "yyyy-MM-dd HH:mm:ss")
    };
    props.setProperty(markerKey, JSON.stringify(result));
    Logger.log(JSON.stringify(result));
    return result;
  } finally {
    lock.releaseLock();
  }
}
