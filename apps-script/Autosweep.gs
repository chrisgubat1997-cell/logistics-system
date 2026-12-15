/**
 * LOGIS-TECH SYSTEM — AUTOSWEEP MONITORING
 * Uses one shared Autosweep spreadsheet across GEMCOR and GREENLIGHT.
 * LIVE and DEMO remain isolated through separate configuration IDs.
 * Uploaded PDFs are parsed client-side and are not stored.
 */

var AUTOSWEEP_SHEETS_ = {
  vehicles: {
    name: "AUTOSWEEP_VEHICLES",
    headers: ["VEHICLE_ID","COMPANY","PLATE_NUMBER","TAG_NUMBER","STATUS","CREATED_AT","UPDATED_AT"]
  },
  soa: {
    name: "AUTOSWEEP_SOA",
    headers: ["SOA_ID","COMPANY","ACCOUNT_NAME","ACCOUNT_NUMBER","TAG_NUMBER","PLATE_NUMBER","PERIOD_START","PERIOD_END","PREVIOUS_BALANCE","TOTAL_LOAD","TOTAL_USAGE","TOTAL_ADJUSTMENT","ENDING_BALANCE","TRANSACTION_COUNT","CREATED_BY","CREATED_AT"]
  },
  transactions: {
    name: "AUTOSWEEP_TRANSACTIONS",
    headers: ["TRANSACTION_ID","SOA_ID","COMPANY","TAG_NUMBER","PLATE_NUMBER","TRANSACTION_DATE","TRANSACTION_TIME","REFERENCE_NUMBER","TRANSACTION_TYPE","DESCRIPTION","AMOUNT","ASSIGNMENT","ASSOCIATE_1_SHARE","ASSOCIATE_2_SHARE","CREATED_AT"]
  },
  adjustments: {
    name: "AUTOSWEEP_BALANCE_ADJUSTMENTS",
    headers: ["ADJUSTMENT_ID","TAG_NUMBER","PLATE_NUMBER","EFFECTIVE_DATE","ASSIGNMENT","ASSOCIATE_1_AMOUNT","ASSOCIATE_2_AMOUNT","REMARKS","CREATED_BY","CREATED_AT"]
  },
  transfers: {
    name: "AUTOSWEEP_BALANCE_TRANSFERS",
    headers: ["TRANSFER_ID","TAG_NUMBER","PLATE_NUMBER","FROM_ASSOCIATE","TO_ASSOCIATE","AMOUNT","REMARKS","TRANSFERRED_BY","CREATED_AT"]
  }
};

function autosweepActiveCompany_() {
  if (!ACTIVE_COMPANY_CONTEXT_ || !ACTIVE_COMPANY_CONTEXT_.company) {
    throw new Error("COMPANY_CONTEXT_REQUIRED: Active company could not be resolved. Please log in again.");
  }
  return String(ACTIVE_COMPANY_CONTEXT_.company).toUpperCase();
}

function autosweepDatabase_() {
  var environment = getDatabaseEnvironment_();
  var spreadsheetId = environment === "DEMO"
    ? CONFIG.DEMO_AUTOSWEEP_SHARED_DATABASE_SPREADSHEET_ID
    : CONFIG.AUTOSWEEP_SHARED_DATABASE_SPREADSHEET_ID;

  if (!spreadsheetId) {
    throw new Error("AUTOSWEEP_DATABASE_NOT_CONFIGURED: The shared Autosweep database is not configured for " + environment + " mode.");
  }

  return SpreadsheetApp.openById(spreadsheetId);
}

function autosweepEnsureSheets_() {
  var ss = autosweepDatabase_();
  var created = [];
  Object.keys(AUTOSWEEP_SHEETS_).forEach(function(key) {
    var def = AUTOSWEEP_SHEETS_[key];
    var sheet = ss.getSheetByName(def.name);
    if (!sheet) {
      sheet = ss.insertSheet(def.name);
      sheet.getRange(1, 1, 1, def.headers.length).setValues([def.headers]);
      created.push(def.name);
    } else {
      var current = sheet.getRange(1, 1, 1, def.headers.length).getDisplayValues()[0];
      for (var i = 0; i < def.headers.length; i++) {
        if (String(current[i] || "").trim() !== def.headers[i]) {
          throw new Error("Header mismatch in " + def.name + " at column " + (i + 1) + ". Expected " + def.headers[i] + ".");
        }
      }
    }
    sheet.setFrozenRows(1);
  });
  return {
    success: true,
    company: autosweepActiveCompany_(),
    databaseEnvironment: getDatabaseEnvironment_(),
    sheets: Object.keys(AUTOSWEEP_SHEETS_).map(function(key) { return AUTOSWEEP_SHEETS_[key].name; }),
    created: created
  };
}

function autosweepRequireSheets_() {
  var ss = autosweepDatabase_();
  var result = {};
  Object.keys(AUTOSWEEP_SHEETS_).forEach(function(key) {
    var def = AUTOSWEEP_SHEETS_[key];
    var sheet = ss.getSheetByName(def.name);
    if (!sheet) throw new Error("Missing sheet " + def.name + ". Ask an ADMIN to run Autosweep Setup first.");
    result[key] = sheet;
  });
  return result;
}

function autosweepRows_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  return sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
}

function autosweepText_(value, label, maxLength) {
  var result = String(value == null ? "" : value).trim();
  if (!result || result.length > (maxLength || 200)) throw new Error("Invalid " + label + ".");
  return result;
}

function autosweepMoney_(value, label) {
  if (value === "" || value === null || value === undefined) throw new Error("Missing " + label + ".");
  var raw = String(value).trim();
  var negative = /^\s*\(/.test(raw) || /^\s*-/.test(raw);
  var normalized = raw.replace(/^(?:PHP|Php)\s*/i, "").replace(/[₱,\s()]/g, "").replace(/^[-+]/, "");
  var number = Number(normalized);
  if (!isFinite(number)) throw new Error("Invalid " + label + ": " + raw);
  number = negative ? -Math.abs(number) : Math.abs(number);
  return Math.round(number * 100) / 100;
}

function autosweepDate_(value, label) {
  var input = String(value || "").trim();
  var match = input.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (match) return match[3] + "-" + match[1] + "-" + match[2];
  match = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return input;
  throw new Error("Invalid " + label + " date: " + input);
}

function autosweepCanonicalCompany_(value) {
  var company = String(value || "").trim().toUpperCase();
  if (company === "GEMCOR" || company === "GREENMETAL" || company.indexOf("GREENMETAL") >= 0) return "GREENMETAL";
  if (company === "GPI" || company === "GREENLIGHT" || company.indexOf("GREENLIGHT") >= 0) return "GREENLIGHT";
  return company;
}

function autosweepAccountMatchesCompany_(accountName, company) {
  var accountCompany = autosweepCanonicalCompany_(accountName);
  var activeCompany = autosweepCanonicalCompany_(company);
  return !!accountCompany && accountCompany === activeCompany;
}

function autosweepSetupSheetsApi_(payload) {
  authorizeRole_(payload, ["ADMIN"]);
  return autosweepEnsureSheets_();
}

function autosweepSaveVehicleApi_(payload) {
  var account = authorizeRole_(payload, ["ADMIN", "LOGISTICS"]);
  var company = autosweepActiveCompany_();
  var sheets = autosweepRequireSheets_();
  var plate = autosweepText_(payload.plateNumber, "plate number", 40).toUpperCase();
  var tag = autosweepText_(payload.tagNumber, "Autosweep tag number", 40).replace(/\s/g, "");
  var status = String(payload.status || "ACTIVE").trim().toUpperCase();
  if (!/^\d{5,}$/.test(tag)) throw new Error("Autosweep Tag Number must contain at least 5 digits.");
  if (status !== "ACTIVE" && status !== "INACTIVE") throw new Error("Invalid vehicle status.");

  var rows = autosweepRows_(sheets.vehicles);
  var rowIndex = -1;
  rows.forEach(function(row, index) {
    if (String(row[3]).replace(/\s/g, "") === tag) rowIndex = index + 2;
  });
  var duplicatePlate = rows.some(function(row) {
    return String(row[2]).toUpperCase() === plate &&
      String(row[3]).replace(/\s/g, "") !== tag &&
      String(row[4]).toUpperCase() === "ACTIVE";
  });
  if (duplicatePlate) throw new Error("This plate number is already mapped to another active Autosweep tag.");

  var now = new Date();
  var existing = rowIndex > 0 ? sheets.vehicles.getRange(rowIndex, 1, 1, 7).getValues()[0] : null;
  var record = [
    existing ? existing[0] : Utilities.getUuid(),
    existing ? existing[1] : company,
    plate,
    tag,
    status,
    existing ? existing[5] : now,
    now
  ];
  if (rowIndex > 0) sheets.vehicles.getRange(rowIndex, 1, 1, record.length).setValues([record]);
  else sheets.vehicles.appendRow(record);

  return { success: true, company: company, plateNumber: plate, tagNumber: tag, status: status, savedBy: account.username };
}

function autosweepSaveSOAApi_(payload) {
  var account = authorizeRole_(payload, ["ADMIN", "LOGISTICS"]);
  var company = autosweepActiveCompany_();
  var sheets = autosweepRequireSheets_();

  // Keep the original SOA account name for reference, but do not use it to
  // reject a shared vehicle. Vehicle ownership is determined by the active
  // LOGIS-TECH database and the registered Tag Number mapping.
  var accountName = autosweepText_(payload.accountName, "SOA account name", 200);

  var tag = autosweepText_(payload.tagNumber, "Autosweep tag number", 40).replace(/\s/g, "");
  var periodStart = autosweepDate_(payload.periodStart, "period start");
  var periodEnd = autosweepDate_(payload.periodEnd, "period end");
  var pdfEndingBalance = payload.endingBalance == null ? null : autosweepMoney_(payload.endingBalance, "SOA ending balance");
  var totalLoad = autosweepMoney_(payload.totalLoad == null ? 0 : payload.totalLoad, "total load");
  var totalUsage = Math.abs(autosweepMoney_(payload.totalUsage == null ? 0 : payload.totalUsage, "total usage"));
  var totalAdjustment = autosweepMoney_(payload.totalAdjustment == null ? 0 : payload.totalAdjustment, "total adjustment");
  var transactions = Array.isArray(payload.transactions) ? payload.transactions : [];
  if (transactions.length > 2000) throw new Error("SOA cannot contain more than 2,000 extracted transactions.");
  var vehicleRows = autosweepRows_(sheets.vehicles);
  var vehicle = null;
  var vehicleRowIndex = -1;
  vehicleRows.forEach(function(row, index) {
    if (String(row[3]).replace(/\s/g, "") === tag && String(row[4]).toUpperCase() === "ACTIVE") {
      vehicle = { plateNumber: String(row[2]) };
      vehicleRowIndex = index + 2;
    }
  });
  if (!vehicle && payload.plateNumber) {
    var selectedPlate = String(payload.plateNumber).trim().toUpperCase();
    vehicleRows.forEach(function(row, index) {
      if (String(row[2]).trim().toUpperCase() === selectedPlate && String(row[4]).toUpperCase() === "ACTIVE") {
        vehicle = { plateNumber: String(row[2]), rowIndex: index + 2 };
      }
    });
    if (!vehicle) throw new Error("The selected plate number is not an active registered vehicle.");
    // Persist the manually confirmed SOA Tag Number against the selected plate.
    // Prevent assigning a tag that is already mapped to a different active plate.
    var tagUsedByOther = vehicleRows.some(function(row) {
      return String(row[3]).replace(/\s/g, "") === tag &&
        String(row[2]).trim().toUpperCase() !== selectedPlate &&
        String(row[4]).toUpperCase() === "ACTIVE";
    });
    if (tagUsedByOther) throw new Error("This Tag Number is already assigned to another active vehicle.");
    sheets.vehicles.getRange(vehicle.rowIndex, 4).setValue(tag);
  }
  if (!vehicle) throw new Error("No active vehicle mapping was found for Tag Number " + tag + ". Select a registered plate manually or add the mapping in Vehicle Management.");

  // Every SOA transaction, including replenishments/top-ups, is assigned
  // individually by the user in the review table.
  var prepared = transactions.map(function(item, index) {
    var assignment = String(item.assignment || "").trim().toUpperCase();
    if (["ASSOCIATE_1", "ASSOCIATE_2", "SHARED"].indexOf(assignment) < 0) {
      throw new Error("Transaction " + (index + 1) + " has no valid associate assignment.");
    }
    var type = autosweepText_(item.type, "transaction type", 80);
    var transactionCompany = autosweepCanonicalCompany_(item.company || company);
    if (["GREENMETAL", "GREENLIGHT"].indexOf(transactionCompany) < 0) {
      throw new Error("Transaction " + (index + 1) + " must be assigned to GEMCOR or GPI.");
    }
    var amount = autosweepMoney_(item.amount, "transaction amount");
    if (/TOLL|USAGE/i.test(type)) amount = -Math.abs(amount);

    var share1 = assignment === "ASSOCIATE_1" ? amount : 0;
    var share2 = assignment === "ASSOCIATE_2" ? amount : 0;
    if (assignment === "SHARED") {
      share1 = Math.round((amount / 2) * 100) / 100;
      share2 = Math.round((amount - share1) * 100) / 100;
    }

    return {
      row: [
        Utilities.getUuid(), "", transactionCompany, tag, vehicle.plateNumber,
        autosweepDate_(item.date, "transaction"),
        String(item.time || ""), String(item.reference || ""),
        type, String(item.details || ""), amount, assignment, share1, share2, new Date()
      ]
    };
  });

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var soaId = Utilities.getUuid();
  try {
    var existingSoas = autosweepRows_(sheets.soa);
    // Previous Balance comes from the latest saved system balance for this Tag Number.
    var priorSoa = null;
    existingSoas.forEach(function(row) {
      if (String(row[4]).replace(/\s/g, "") === tag && (!priorSoa || String(row[7]) > String(priorSoa[7]))) priorSoa = row;
    });
    var systemPreviousBalance = null;
    if (priorSoa) {
      systemPreviousBalance = Number(priorSoa[12]);
    } else {
      // First SOA fallback: ADMIN-entered opening balance, never the PDF Previous Balance.
      var adjustmentRows = autosweepRows_(sheets.adjustments);
      var priorAdjustment = null;
      adjustmentRows.forEach(function(row) {
        if (String(row[1]).replace(/\s/g, "") === tag && (!priorAdjustment || String(row[3]) > String(priorAdjustment[3]))) priorAdjustment = row;
      });
      if (priorAdjustment) systemPreviousBalance = (Number(priorAdjustment[5]) || 0) + (Number(priorAdjustment[6]) || 0);
    }
    if (systemPreviousBalance === null || !isFinite(systemPreviousBalance)) {
      throw new Error("No existing system balance was found for this vehicle. Save an ADMIN opening balance first; the PDF Previous Balance will not be used.");
    }
    systemPreviousBalance = Math.round(systemPreviousBalance * 100) / 100;
    var endingBalance = Math.round((systemPreviousBalance + totalLoad - totalUsage + totalAdjustment) * 100) / 100;
    var duplicate = existingSoas.some(function(row) {
      return String(row[4]) === tag &&
        String(row[6]) === periodStart &&
        String(row[7]) === periodEnd;
    });
    if (duplicate) throw new Error("A SOA for this vehicle and statement period has already been saved.");

    var now = new Date();
    var soaRow = [
      soaId, company, accountName, String(payload.accountNumber || ""),
      tag, vehicle.plateNumber, periodStart, periodEnd,
      systemPreviousBalance,
      totalLoad,
      totalUsage,
      totalAdjustment,
      endingBalance, prepared.length, account.username, now
    ];
    sheets.soa.appendRow(soaRow);
    var transactionRows = prepared.map(function(item) {
      item.row[1] = soaId;
      item.row[14] = now;
      return item.row;
    });
    if (transactionRows.length) {
      sheets.transactions.getRange(sheets.transactions.getLastRow() + 1, 1, transactionRows.length, transactionRows[0].length).setValues(transactionRows);
    }
  } catch (error) {
    // If the SOA header was written but transaction write failed, remove that header to avoid a partial record.
    var last = sheets.soa.getLastRow();
    if (last >= 2 && String(sheets.soa.getRange(last, 1).getValue()) === soaId) sheets.soa.deleteRow(last);
    throw error;
  } finally {
    lock.releaseLock();
  }

  return {
    success: true,
    soaId: soaId,
    transactionCount: prepared.length,
    previousBalance: systemPreviousBalance,
    endingBalance: endingBalance,
    pdfEndingBalance: pdfEndingBalance,
    company: company,
    plateNumber: vehicle.plateNumber,
    period: periodStart + " - " + periodEnd,
    databaseEnvironment: getDatabaseEnvironment_(),
    originalPdfStored: false
  };
}

function autosweepSaveBalanceAdjustmentApi_(payload) {
  var account = authorizeRole_(payload, ["ADMIN"]);
  var sheets = autosweepRequireSheets_();
  var tag = autosweepText_(payload.tagNumber, "Autosweep tag number", 40).replace(/\s/g, "");
  var effectiveDate = autosweepDate_(payload.effectiveDate, "balance effective");
  var assignment = String(payload.assignment || "").trim().toUpperCase();
  if (["ASSOCIATE_1", "ASSOCIATE_2", "SHARED"].indexOf(assignment) < 0) {
    throw new Error("Select a valid associate assignment.");
  }
  var amount = autosweepMoney_(payload.amount, "opening balance");
  var remarks = autosweepText_(payload.remarks, "remarks", 500);
  var vehicles = autosweepRows_(sheets.vehicles);
  var vehicle = null;
  vehicles.forEach(function(row) {
    if (String(row[3]).replace(/\s/g, "") === tag && String(row[4]).toUpperCase() === "ACTIVE") {
      vehicle = { plateNumber: String(row[2]) };
    }
  });
  if (!vehicle) throw new Error("No active vehicle mapping was found for Tag Number " + tag + ".");

  var share1 = assignment === "ASSOCIATE_1" ? amount : 0;
  var share2 = assignment === "ASSOCIATE_2" ? amount : 0;
  if (assignment === "SHARED") {
    share1 = Math.round((amount / 2) * 100) / 100;
    share2 = Math.round((amount - share1) * 100) / 100;
  }

  var now = new Date();
  var row = [
    Utilities.getUuid(), tag, vehicle.plateNumber, effectiveDate, assignment,
    share1, share2, remarks, account.username, now
  ];
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    sheets.adjustments.appendRow(row);
  } finally {
    lock.releaseLock();
  }

  return {
    success: true,
    plateNumber: vehicle.plateNumber,
    tagNumber: tag,
    effectiveDate: effectiveDate,
    assignment: assignment,
    associate1Amount: share1,
    associate2Amount: share2,
    savedBy: account.username
  };
}

function autosweepSaveBalanceTransferApi_(payload) {
  var account = authorizeRole_(payload, ["ADMIN"]);
  var sheets = autosweepRequireSheets_();
  var tag = autosweepText_(payload.tagNumber, "Autosweep tag number", 40).replace(/\\s/g, "");
  var from = String(payload.fromAssociate || "").trim().toUpperCase();
  var to = String(payload.toAssociate || "").trim().toUpperCase();
  if (!((from === "ASSOCIATE_1" && to === "ASSOCIATE_2") || (from === "ASSOCIATE_2" && to === "ASSOCIATE_1"))) {
    throw new Error("Select two different valid associates.");
  }
  var amount = Math.abs(autosweepMoney_(payload.amount, "transfer amount"));
  if (amount <= 0) throw new Error("Transfer amount must be greater than zero.");
  var remarks = String(payload.remarks || "").trim().slice(0, 500);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var current = autosweepGetDataApi_(payload);
    var vehicle = (current.vehicles || []).filter(function(item) {
      return String(item.tagNumber).replace(/\\s/g, "") === tag && String(item.status).toUpperCase() === "ACTIVE";
    })[0];
    if (!vehicle) throw new Error("No active vehicle was found for Tag Number " + tag + ".");
    var sourceBalance = from === "ASSOCIATE_1" ? Number(vehicle.associate1Net) || 0 : Number(vehicle.associate2Net) || 0;
    if (sourceBalance <= 0) throw new Error("The selected associate has no positive balance to transfer.");
    if (Math.abs(sourceBalance - amount) > 0.01) {
      throw new Error("Balance changed or amount mismatch. Current source balance is ₱" + sourceBalance.toFixed(2) + ". Refresh and try again.");
    }
    sheets.transfers.appendRow([
      Utilities.getUuid(), tag, vehicle.plateNumber, from, to, amount, remarks,
      account.username, new Date()
    ]);
    return {
      success: true, tagNumber: tag, plateNumber: vehicle.plateNumber,
      fromAssociate: from, toAssociate: to, amount: amount, savedBy: account.username
    };
  } finally {
    lock.releaseLock();
  }
}

function autosweepGetDataApi_(payload) {
  authorizeRole_(payload, ["ADMIN", "LOGISTICS"]);
  var company = autosweepActiveCompany_();
  var sheets = autosweepRequireSheets_();
  // All authorized GEMCOR and GREENLIGHT logistics accounts read the same shared records.
  var vehicles = autosweepRows_(sheets.vehicles);
  var soas = autosweepRows_(sheets.soa);
  var transactions = autosweepRows_(sheets.transactions);
  var adjustments = autosweepRows_(sheets.adjustments);
  var transfers = autosweepRows_(sheets.transfers);

  var latestByTag = {};
  soas.forEach(function(row) {
    var key = String(row[4]);
    if (!latestByTag[key] || String(row[7]) > String(latestByTag[key][7])) latestByTag[key] = row;
  });

  var latestAdjustmentByTag = {};
  adjustments.forEach(function(row) {
    var key = String(row[1]);
    var current = latestAdjustmentByTag[key];
    var candidateDate = String(row[3] || "");
    var currentDate = current ? String(current[3] || "") : "";
    var candidateCreated = row[9] instanceof Date ? row[9].getTime() : new Date(row[9]).getTime();
    var currentCreated = current ? (current[9] instanceof Date ? current[9].getTime() : new Date(current[9]).getTime()) : -1;
    if (!current || candidateDate > currentDate || (candidateDate === currentDate && candidateCreated >= currentCreated)) {
      latestAdjustmentByTag[key] = row;
    }
  });

  var balancesByVehicle = {};
  // Associate balances are carried forward from the latest saved SOA's
  // Previous Balance/opening allocation, then updated ONLY with transactions
  // belonging to that latest SOA. Older SOA transactions are already reflected
  // in the latest SOA Previous Balance and must not be added a second time.
  transactions.forEach(function(row) {
    var key = String(row[3]);
    var latestSoa = latestByTag[key];
    if (!latestSoa || String(row[1]) !== String(latestSoa[0])) return;
    if (!balancesByVehicle[key]) balancesByVehicle[key] = { associate1: 0, associate2: 0, unassigned: 0 };
    if (String(row[11]) === "ASSOCIATE_1") balancesByVehicle[key].associate1 += Number(row[12]) || 0;
    else if (String(row[11]) === "ASSOCIATE_2") balancesByVehicle[key].associate2 += Number(row[13]) || 0;
    else if (String(row[11]) === "SHARED") {
      balancesByVehicle[key].associate1 += Number(row[12]) || 0;
      balancesByVehicle[key].associate2 += Number(row[13]) || 0;
    } else balancesByVehicle[key].unassigned += Number(row[10]) || 0;
  });

  transfers.forEach(function(row) {
    var key = String(row[1]);
    if (!balancesByVehicle[key]) balancesByVehicle[key] = { associate1: 0, associate2: 0, unassigned: 0 };
    var amount = Number(row[5]) || 0;
    if (String(row[3]) === "ASSOCIATE_1" && String(row[4]) === "ASSOCIATE_2") {
      balancesByVehicle[key].associate1 -= amount;
      balancesByVehicle[key].associate2 += amount;
    } else if (String(row[3]) === "ASSOCIATE_2" && String(row[4]) === "ASSOCIATE_1") {
      balancesByVehicle[key].associate2 -= amount;
      balancesByVehicle[key].associate1 += amount;
    }
  });

  return {
    success: true,
    company: company,
    databaseEnvironment: getDatabaseEnvironment_(),
    vehicles: vehicles.map(function(row) {
      var tagKey = String(row[3]);
      var balance = balancesByVehicle[tagKey] || { associate1: 0, associate2: 0, unassigned: 0 };
      var soa = latestByTag[tagKey];
      var baseline = latestAdjustmentByTag[tagKey] || null;
      var opening1 = baseline ? Number(baseline[5]) || 0 : 0;
      var opening2 = baseline ? Number(baseline[6]) || 0 : 0;
      return {
        vehicleId: row[0], company: row[1], plateNumber: row[2], tagNumber: row[3], status: row[4],
        actualBalance: soa ? Number(soa[12]) || 0 : null,
        systemBalance: soa ? Number(soa[12]) || 0 : (baseline ? (Number(baseline[5]) || 0) + (Number(baseline[6]) || 0) : null),
        periodStart: soa ? soa[6] : "", periodEnd: soa ? soa[7] : "",
        latestSoaId: soa ? String(soa[0]) : "",
        associate1Net: Math.round((opening1 + balance.associate1) * 100) / 100,
        associate2Net: Math.round((opening2 + balance.associate2) * 100) / 100,
        openingAssociate1: opening1,
        openingAssociate2: opening2,
        balanceAsOfDate: baseline ? baseline[3] : "",
        balanceAssignment: baseline ? baseline[4] : "",
        balanceRemarks: baseline ? baseline[7] : "",
        unassignedNet: Math.round(balance.unassigned * 100) / 100
      };
    }),
    soas: soas.map(function(row) {
      return {
        soaId: row[0], company: row[1], accountName: row[2], accountNumber: row[3],
        tagNumber: row[4], plateNumber: row[5], periodStart: row[6], periodEnd: row[7],
        previousBalance: row[8], totalLoad: row[9], totalUsage: row[10],
        totalAdjustment: row[11], endingBalance: row[12], transactionCount: row[13],
        createdBy: row[14], createdAt: row[15]
      };
    }),
    transactions: transactions.map(function(row) {
      return {
        transactionId: row[0], soaId: row[1], company: row[2], tagNumber: row[3],
        plateNumber: row[4], date: row[5], time: row[6], reference: row[7],
        type: row[8], details: row[9], amount: row[10], assignment: row[11],
        associate1Share: row[12], associate2Share: row[13]
      };
    }),
    transfers: transfers.map(function(row) {
      return {
        transferId: row[0], tagNumber: row[1], plateNumber: row[2],
        fromAssociate: row[3], toAssociate: row[4], amount: row[5],
        remarks: row[6], transferredBy: row[7], createdAt: row[8]
      };
    })
  };
}

function handleAutosweepAction_(action, payload) {
  payload = payload || {};
  try {
    if (action === "autosweepSetupSheets") return autosweepSetupSheetsApi_(payload);
    if (action === "autosweepSaveVehicle") return autosweepSaveVehicleApi_(payload);
    if (action === "autosweepSaveSOA") return autosweepSaveSOAApi_(payload);
    if (action === "autosweepSaveBalanceAdjustment") return autosweepSaveBalanceAdjustmentApi_(payload);
    if (action === "autosweepSaveBalanceTransfer") return autosweepSaveBalanceTransferApi_(payload);
    if (action === "autosweepGetData") return autosweepGetDataApi_(payload);
    return { success: false, error: "Unknown Autosweep action: " + action };
  } catch (error) {
    console.error("AUTOSWEEP ERROR [" + action + "]: " + error.message);
    return { success: false, error: error.message, message: error.message };
  }
}
