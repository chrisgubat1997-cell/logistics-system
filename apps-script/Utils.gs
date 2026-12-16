/* =========================================================
   LOGIS-TECH SYSTEM
   UTILITIES
   Utils.gs
   ========================================================= */


/* =========================================================
   GET DATABASE
========================================================= */

var ACTIVE_COMPANY_CONTEXT_ = null;

/*
 * Per-execution Spreadsheet/Sheet handle cache.
 * This avoids repeatedly calling openById() and getSheetByName()
 * during one Apps Script request. It does not cache cell values,
 * so reads and writes continue to use the live spreadsheet data.
 */
var ACTIVE_SPREADSHEET_HANDLES_ = {};
var ACTIVE_SHEET_HANDLES_ = {};

function getSpreadsheetHandle_(spreadsheetId) {
  const id = String(spreadsheetId || "").trim();
  if (!id) throw new Error("Spreadsheet ID is required.");
  if (!ACTIVE_SPREADSHEET_HANDLES_[id]) {
    ACTIVE_SPREADSHEET_HANDLES_[id] = SpreadsheetApp.openById(id);
  }
  return ACTIVE_SPREADSHEET_HANDLES_[id];
}

function getDatabaseEnvironment_() {
  const value = String(PropertiesService.getScriptProperties().getProperty("GLOBAL_DATABASE_ENVIRONMENT") || "LIVE").trim().toUpperCase();
  return value === "DEMO" ? "DEMO" : "LIVE";
}

function getDatabaseEnvironmentVersion_() {
  return String(PropertiesService.getScriptProperties().getProperty("GLOBAL_ENV_VERSION") || "1");
}

function getUsersSpreadsheetId_() {
  return getDatabaseEnvironment_() === "DEMO"
    ? CONFIG.DEMO_USERS_SPREADSHEET_ID
    : AUTH_SPREADSHEET_ID;
}

function getOperationalDatabaseId_(company) {
  const normalized = String(company || "GREENMETAL").trim().toUpperCase();
  if (getDatabaseEnvironment_() === "DEMO") {
    if (normalized === "GREENLIGHT") {
      if (!CONFIG.DEMO_GREENLIGHT_DATABASE_SPREADSHEET_ID) {
        throw new Error("GPI_DEMO_NOT_CONFIGURED: Greenlight DEMO is not configured yet. Please switch to GEMCOR.");
      }
      return CONFIG.DEMO_GREENLIGHT_DATABASE_SPREADSHEET_ID;
    }
    return CONFIG.DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID;
  }
  return normalized === "GREENLIGHT"
    ? CONFIG.GREENLIGHT_DATABASE_SPREADSHEET_ID
    : CONFIG.GREENMETAL_DATABASE_SPREADSHEET_ID;
}

function getDriveFolderId_(kind) {
  const demo = getDatabaseEnvironment_() === "DEMO";
  const map = demo ? {
    ROOT: CONFIG.DEMO_ROOT_FOLDER_ID,
    REQUEST_CENTER: CONFIG.DEMO_REQUEST_CENTER_ATTACHMENTS_FOLDER_ID,
    HELP_FEEDBACK: CONFIG.DEMO_HELP_FEEDBACK_ATTACHMENTS_FOLDER_ID
  } : {
    ROOT: CONFIG.ROOT_FOLDER_ID,
    REQUEST_CENTER: CONFIG.REQUEST_CENTER_ATTACHMENTS_FOLDER_ID,
    HELP_FEEDBACK: CONFIG.HELP_FEEDBACK_ATTACHMENTS_FOLDER_ID
  };
  const id = map[kind];
  if (!id) throw new Error("Drive storage is not configured for " + kind + " in " + (demo ? "DEMO" : "LIVE") + " mode.");
  return id;
}

function assertSessionEnvironment_(session) {
  if (!session || String(session.environmentVersion || "") !== getDatabaseEnvironmentVersion_()) {
    throw new Error("ENVIRONMENT_CHANGED: The system environment was changed by an administrator. Please log in again.");
  }
}

function getDatabase() {
  const context = ACTIVE_COMPANY_CONTEXT_;
  const company = context && context.company ? context.company : "GREENMETAL";
  const spreadsheetId = context && context.spreadsheetId
    ? context.spreadsheetId
    : getOperationalDatabaseId_(company);
  if (!spreadsheetId) throw new Error("No operational database is configured for " + company + ".");
  return getSpreadsheetHandle_(spreadsheetId);
}


/* =========================================================
   GET SHEET
========================================================= */

function getSheet(sheetName) {
  const name = String(sheetName || "").trim();
  const isUsersSheet = name.toUpperCase() === "USERS";
  const spreadsheetId = isUsersSheet
    ? getUsersSpreadsheetId_()
    : (ACTIVE_COMPANY_CONTEXT_ && ACTIVE_COMPANY_CONTEXT_.spreadsheetId
        ? ACTIVE_COMPANY_CONTEXT_.spreadsheetId
        : getOperationalDatabaseId_(ACTIVE_COMPANY_CONTEXT_ && ACTIVE_COMPANY_CONTEXT_.company
            ? ACTIVE_COMPANY_CONTEXT_.company
            : "GREENMETAL"));

  const cacheKey = String(spreadsheetId) + "::" + name;
  if (ACTIVE_SHEET_HANDLES_[cacheKey]) return ACTIVE_SHEET_HANDLES_[cacheKey];

  const ss = getSpreadsheetHandle_(spreadsheetId);
  const sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error("Sheet not found: " + name);

  ACTIVE_SHEET_HANDLES_[cacheKey] = sheet;
  return sheet;
}


/* =========================================================
   GET ROOT FOLDER
========================================================= */

function getRootFolder() {

  return DriveApp.getFolderById(getDriveFolderId_("ROOT"));

}


/* =========================================================
   GET SUBFOLDER
========================================================= */

function getOrCreateFolder(parentFolder, folderName) {

  const folders =
    parentFolder.getFoldersByName(folderName);

  if (folders.hasNext()) {

    return folders.next();

  }

  return parentFolder.createFolder(folderName);

}


/* =========================================================
   YEAR FOLDER
========================================================= */

function getYearFolder(parentFolder, year) {

  return getOrCreateFolder(
    parentFolder,
    String(year)
  );

}


/* =========================================================
   RECORD TO OBJECT
========================================================= */

function rowToObject(headers, row) {

  const obj = {};

  headers.forEach(function(header, index) {

    obj[header] =
      row[index] !== undefined
        ? row[index]
        : "";

  });

  return obj;

}



/* =========================================================
   GET ALL RECORDS
   OPTIMIZED VERSION: 20261014-01
========================================================= */

function getAllRecords(sheetName) {
  const sheet = getSheet(sheetName);

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  // Walang data o headers
  if (lastRow <= 1 || lastCol <= 0) {
    return [];
  }

  // Basahin lamang ang aktuwal na used range
  const values = sheet
    .getRange(1, 1, lastRow, lastCol)
    .getValues();

  const headers = values[0];

  const records = [];

  for (let i = 1; i < values.length; i++) {
    const row = values[i];

    // Laktawan ang mga row na walang laman
    const hasData = row.some(function(value) {
      return value !== "" && value !== null;
    });

    if (!hasData) {
      continue;
    }

    records.push(rowToObject(headers, row));
  }

  return records;
}


/* =========================================================
   FIND RECORD
   OPTIMIZED VERSION: 20261014-01

   Binabasa muna ang target column.
   Binabasa lamang ang buong row kapag may match.
========================================================= */

function findRecord(sheetName, columnName, value) {
  const sheet = getSheet(sheetName);

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow <= 1 || lastCol <= 0) {
    return null;
  }

  // Basahin ang headers
  const headers = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0];

  const columnIndex = headers.findIndex(function(header) {
    return String(header).trim() === String(columnName).trim();
  });

  if (columnIndex === -1) {
    throw new Error(
      "Column not found: " + columnName +
      " in sheet: " + sheetName
    );
  }

  // Basahin lamang ang column na hinahanap
  const targetValues = sheet
    .getRange(2, columnIndex + 1, lastRow - 1, 1)
    .getValues();

  const searchValue = String(value);

  for (let i = 0; i < targetValues.length; i++) {
    if (String(targetValues[i][0]) === searchValue) {
      // Basahin lamang ang buong row na tumugma
      const matchedRow = sheet
        .getRange(i + 2, 1, 1, lastCol)
        .getValues()[0];

      return rowToObject(headers, matchedRow);
    }
  }

  return null;
}


/* =========================================================
   CREATE UNIQUE ID
========================================================= */

function generateId(prefix) {

  return (

    prefix +
    "-" +
    Utilities.getUuid()

  );

}


/* =========================================================
   FORMAT DATE
========================================================= */

function formatDate(date) {

  return Utilities.formatDate(
    date,
    CONFIG.TIMEZONE,
    "yyyy-MM-dd"
  );

}


/* =========================================================
   FORMAT DATETIME
========================================================= */

function formatDateTime(date) {

  return Utilities.formatDate(
    date,
    CONFIG.TIMEZONE,
    "yyyy-MM-dd HH:mm:ss"
  );

}


/* =========================================================
   GET CURRENT YEAR
========================================================= */

function getCurrentYear() {

  return Number(
    Utilities.formatDate(
      new Date(),
      CONFIG.TIMEZONE,
      "yyyy"
    )
  );

}



/* =========================================================
   COMPANY CONTEXT
   Resolved from the authenticated session + central USERS DB.
   Client-supplied company values are never trusted.
========================================================= */
function getCentralUsersSheet_() {
  const ss = getSpreadsheetHandle_(getUsersSpreadsheetId_());
  const sheet = ss.getSheetByName(USERS_SHEET_NAME);
  if (!sheet) throw new Error("Central USERS sheet not found.");
  return sheet;
}

function normalizeCompanyAccess_(value) {
  const raw = String(value || "").trim().toUpperCase();
  if (raw === "BOTH") return ["GREENMETAL", "GREENLIGHT"];
  return raw.split(/[,;|]/).map(function(item) {
    return item.trim();
  }).filter(function(item, index, all) {
    return ["GREENMETAL", "GREENLIGHT"].includes(item) && all.indexOf(item) === index;
  });
}

/* =========================================================
   SWITCH ACTIVE COMPANY
   The selected company is verified against the central USERS
   record and stored in the server-side session.
========================================================= */
function switchCompany_(payload) {
  payload = payload || {};
  const token = String(payload.sessionToken || payload.session_token || "").trim();
  const targetCompany = String(payload.company || payload.targetCompany || "").trim().toUpperCase();
  if (!token) throw new Error("AUTH_REQUIRED: Please log out and log in again.");
  if (!["GREENMETAL", "GREENLIGHT"].includes(targetCompany)) {
    return { success: false, code: "INVALID_COMPANY", message: "Please select a valid company." };
  }

  const cache = CacheService.getScriptCache();
  const cacheKey = "LOGISTECH_SESSION_" + token;
  const sessionJson = cache.get(cacheKey);
  if (!sessionJson) throw new Error("SESSION_EXPIRED: Your session expired. Please log in again.");

  let session;
  try { session = JSON.parse(sessionJson); }
  catch (error) { throw new Error("INVALID_SESSION: Please log in again."); }
  assertSessionEnvironment_(session);

  const sheet = getCentralUsersSheet_();
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) throw new Error("No user accounts were found in the central USERS database.");

  const headers = values[0].map(function(value) { return String(value || "").trim().toUpperCase(); });
  const userIdIndex = headers.indexOf("USER_ID");
  const usernameIndex = headers.indexOf("USERNAME");
  const statusIndex = headers.indexOf("STATUS");
  const accessIndex = headers.indexOf("COMPANY_ACCESS");
  const defaultIndex = headers.indexOf("DEFAULT_COMPANY");
  if ([userIdIndex, usernameIndex, statusIndex, accessIndex, defaultIndex].some(function(index) { return index < 0; })) {
    throw new Error("Central USERS is missing a required company authorization header.");
  }

  let matched = null;
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (String(row[userIdIndex] || "").trim() === String(session.userId || "").trim() &&
        String(row[usernameIndex] || "").trim().toLowerCase() === String(session.username || "").trim().toLowerCase()) {
      matched = row;
      break;
    }
  }
  if (!matched) throw new Error("ACCOUNT_NOT_FOUND: Please log in again.");
  if (String(matched[statusIndex] || "").trim().toUpperCase() !== "ACTIVE") {
    throw new Error("ACCOUNT_INACTIVE: This account is not active.");
  }

  const access = normalizeCompanyAccess_(matched[accessIndex]);
  const defaultCompany = String(matched[defaultIndex] || "").trim().toUpperCase();
  if (!access.length || !["GREENMETAL", "GREENLIGHT"].includes(defaultCompany) || access.indexOf(defaultCompany) < 0) {
    throw new Error("COMPANY_NOT_CONFIGURED: Ask the administrator to set a valid COMPANY_ACCESS and DEFAULT_COMPANY.");
  }
  if (access.indexOf(targetCompany) < 0) {
    return {
      success: false,
      code: "COMPANY_ACCESS_DENIED",
      message: "Your account is not authorized to access " + targetCompany + "."
    };
  }

  const spreadsheetId = getOperationalDatabaseId_(targetCompany);
  if (!spreadsheetId) throw new Error("The operational database for " + targetCompany + " is not configured.");

  session.activeCompany = targetCompany;
  session.companyAccess = String(matched[accessIndex] || "").trim().toUpperCase();
  session.defaultCompany = defaultCompany;
  cache.put(cacheKey, JSON.stringify(session), 21600);

  ACTIVE_COMPANY_CONTEXT_ = {
    company: targetCompany,
    companyAccess: access,
    userId: String(session.userId || ""),
    username: String(session.username || ""),
    spreadsheetId: spreadsheetId
  };

  return {
    success: true,
    message: "Company switched successfully.",
    activeCompany: targetCompany,
    companyAccess: session.companyAccess,
    allowedCompanies: access
  };
}

function establishCompanyContext_(payload) {
  payload = payload || {};
  const token = String(payload.sessionToken || payload.session_token || "").trim();
  if (!token) throw new Error("AUTH_REQUIRED: Please log out and log in again.");

  const environmentVersion = getDatabaseEnvironmentVersion_();
  // routeRequest() establishes this context before dispatching a protected
  // action. Reuse it when authorizeRole_() validates the same request token.
  if (ACTIVE_COMPANY_CONTEXT_ &&
      ACTIVE_COMPANY_CONTEXT_.sessionToken === token &&
      ACTIVE_COMPANY_CONTEXT_.environmentVersion === environmentVersion) {
    return ACTIVE_COMPANY_CONTEXT_;
  }

  const sessionJson = CacheService.getScriptCache().get("LOGISTECH_SESSION_" + token);
  if (!sessionJson) throw new Error("SESSION_EXPIRED: Your session expired. Please log in again.");

  let session;
  try { session = JSON.parse(sessionJson); }
  catch (error) { throw new Error("INVALID_SESSION: Please log in again."); }
  assertSessionEnvironment_(session);

  const sheet = getCentralUsersSheet_();
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) throw new Error("No user accounts were found in the central USERS database.");

  const headers = values[0].map(function(value) {
    return String(value || "").trim().toUpperCase();
  });
  const indexes = {
    userId: headers.indexOf("USER_ID"),
    username: headers.indexOf("USERNAME"),
    status: headers.indexOf("STATUS"),
    role: headers.indexOf("ROLE"),
    fullName: headers.indexOf("FULL_NAME"),
    email: headers.indexOf("EMAIL"),
    companyAccess: headers.indexOf("COMPANY_ACCESS"),
    defaultCompany: headers.indexOf("DEFAULT_COMPANY")
  };
  if ([indexes.userId, indexes.username, indexes.status, indexes.companyAccess, indexes.defaultCompany].some(function(index) { return index < 0; })) {
    throw new Error("Central USERS must contain USER_ID, USERNAME, STATUS, COMPANY_ACCESS and DEFAULT_COMPANY headers.");
  }

  let matched = null;
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (String(row[indexes.userId] || "").trim() === String(session.userId || "").trim() &&
        String(row[indexes.username] || "").trim().toLowerCase() === String(session.username || "").trim().toLowerCase()) {
      matched = row;
      break;
    }
  }
  if (!matched) throw new Error("ACCOUNT_NOT_FOUND: Please log in again.");
  if (String(matched[indexes.status] || "").trim().toUpperCase() !== "ACTIVE") {
    throw new Error("ACCOUNT_INACTIVE: This account is not active.");
  }

  const access = normalizeCompanyAccess_(matched[indexes.companyAccess]);
  const defaultCompany = String(matched[indexes.defaultCompany] || "").trim().toUpperCase();
  if (!access.length || !["GREENMETAL", "GREENLIGHT"].includes(defaultCompany) || access.indexOf(defaultCompany) < 0) {
    throw new Error("COMPANY_NOT_CONFIGURED: Ask the administrator to set a valid COMPANY_ACCESS and DEFAULT_COMPANY for this account.");
  }

  const activeCompany = String(session.activeCompany || defaultCompany).trim().toUpperCase();
  if (["GREENMETAL", "GREENLIGHT"].indexOf(activeCompany) < 0 || access.indexOf(activeCompany) < 0) {
    throw new Error("COMPANY_ACCESS_DENIED: This session is not authorized for the selected company.");
  }

  const spreadsheetId = getOperationalDatabaseId_(activeCompany);
  if (!spreadsheetId) throw new Error("The operational database for " + activeCompany + " is not configured.");

  ACTIVE_COMPANY_CONTEXT_ = {
    company: activeCompany,
    companyAccess: access,
    userId: String(session.userId || ""),
    username: String(session.username || ""),
    role: indexes.role >= 0 ? String(matched[indexes.role] || "").trim().toUpperCase() : "",
    fullName: indexes.fullName >= 0 ? String(matched[indexes.fullName] || "").trim() : "",
    email: indexes.email >= 0 ? String(matched[indexes.email] || "").trim() : "",
    status: String(matched[indexes.status] || "").trim().toUpperCase(),
    spreadsheetId: spreadsheetId,
    sessionToken: token,
    environmentVersion: environmentVersion
  };
  return ACTIVE_COMPANY_CONTEXT_;
}

/* =========================================================
   SERVER-SIDE SESSION + ROLE AUTHORIZATION
   A valid login session is required for protected actions.
   Role and account status are checked from one live USERS-sheet read.
========================================================= */

function authorizeRole_(payload, allowedRoles) {
  payload = payload || {};
  allowedRoles = Array.isArray(allowedRoles) ? allowedRoles : [];
  const companyContext = establishCompanyContext_(payload);

  const sessionToken = String(payload.sessionToken || payload.session_token || "").trim();
  if (!sessionToken || companyContext.sessionToken !== sessionToken) {
    throw new Error("AUTH_REQUIRED: Please log out and log in again.");
  }

  /*
   * routeRequest() and establishCompanyContext_ already validated the
   * live server session and central USERS record for this exact token.
   * Reuse that request-scoped context for role authorization.
   */
  let role = String(companyContext.role || "").trim().toUpperCase();

  // Compatibility fallback for older USERS layouts without a populated ROLE column.
  if (!role) {
    const sheet = getSheet("USERS");
    const values = sheet.getDataRange().getValues();
    if (values.length < 2) throw new Error("No user accounts were found.");
    const headers = values[0].map(function(value) {
      return String(value || "").trim().toUpperCase();
    });
    const userIdIndex = headers.indexOf("USER_ID");
    const usernameIndex = headers.indexOf("USERNAME");
    const roleIndex = headers.indexOf("ROLE");
    const statusIndex = headers.indexOf("STATUS");
    if ([userIdIndex, usernameIndex, roleIndex, statusIndex].some(function(i) { return i < 0; })) {
      throw new Error("USERS sheet is missing required authorization columns.");
    }
    let matched = null;
    for (let i = 1; i < values.length; i++) {
      if (String(values[i][userIdIndex] || "").trim() === String(session.userId || "").trim() &&
          String(values[i][usernameIndex] || "").trim().toLowerCase() === String(session.username || "").trim().toLowerCase()) {
        matched = values[i];
        break;
      }
    }
    if (!matched) throw new Error("ACCOUNT_NOT_FOUND: Please log in again.");
    role = String(matched[roleIndex] || "").trim().toUpperCase();
  }

  const account = {
    userId: companyContext.userId,
    username: companyContext.username,
    role: role,
    fullName: companyContext.fullName || "",
    email: companyContext.email || "",
    status: companyContext.status,
    company: companyContext.company,
    companyAccess: companyContext.companyAccess
  };

  if (account.status !== "ACTIVE") throw new Error("ACCOUNT_INACTIVE: This account is not active.");
  if (allowedRoles.indexOf(account.role) === -1) {
    throw new Error("ACCESS_DENIED: Role " + account.role + " is not allowed to perform this action.");
  }

  return account;
}
