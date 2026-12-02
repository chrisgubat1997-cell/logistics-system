/**
 * LOGIS-TECH SYSTEM — DEMO DATA REPAIR V1
 *
 * Run manually from Apps Script: repairDemoData
 * DEMO GEMCOR only. Does not write to LIVE databases.
 *
 * Repairs:
 * 1) Converts the 15 seeded RF EXPENSE rows to the type expected by the RF module.
 * 2) Replaces the 6 synthetic opening-credit ledger entries with genuine demo
 *    overpayment payments created through createPayment(), so the payment and
 *    customer-credit ledgers are linked consistently.
 *
 * Safe to resume: generated payments carry a unique repair remark and are
 * detected on a rerun. Original seeded opening-credit rows are removed only
 * after the replacement overpayment payments exist.
 */
function repairDemoData() {
  const props = PropertiesService.getScriptProperties();
  const markerKey = "LOGISTECH_DEMO_DATA_REPAIR_V1";
  const runningKey = markerKey + "_RUNNING";

  if (typeof getDatabaseEnvironment_ !== "function" || getDatabaseEnvironment_() !== "DEMO") {
    throw new Error("BLOCKED: Switch the system to DEMO mode before running this repair.");
  }
  const demoDbId = String(CONFIG.DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID || "");
  if (!demoDbId || demoDbId !== String(getOperationalDatabaseId_("GREENMETAL") || "")) {
    throw new Error("BLOCKED: Active GEMCOR database does not match the configured DEMO database.");
  }
  if (props.getProperty(markerKey)) {
    throw new Error("Repair already completed: " + props.getProperty(markerKey));
  }
  const running = props.getProperty(runningKey);
  if (running && Date.now() - Number(running) < 30 * 60 * 1000) {
    throw new Error("A DEMO repair is already marked as running. Check Apps Script Executions before retrying.");
  }

  props.setProperty(runningKey, String(Date.now()));
  try {
    const ss = SpreadsheetApp.openById(demoDbId);
    const read = function(sheetName) {
      const sh = ss.getSheetByName(sheetName);
      if (!sh) throw new Error("Missing required DEMO sheet: " + sheetName);
      const lastRow = sh.getLastRow();
      const lastCol = sh.getLastColumn();
      if (lastRow < 2 || lastCol < 1) return [];
      const headers = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(v => String(v || "").trim().toUpperCase());
      return sh.getRange(2, 1, lastRow - 1, lastCol).getValues()
        .map((row, index) => {
          if (!row.some(v => v !== "" && v !== null)) return null;
          const obj = {};
          headers.forEach((h, i) => { if (h) obj[h] = row[i]; });
          obj.__rowIndex = index + 2;
          return obj;
        })
        .filter(Boolean);
    };
    const headerMap = function(sheet) {
      const values = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
      const map = {};
      values.forEach((v, i) => { map[String(v || "").trim().toUpperCase()] = i + 1; });
      return map;
    };
    const requireColumns = function(sheet, names) {
      const map = headerMap(sheet);
      const missing = names.filter(n => !map[n]);
      if (missing.length) throw new Error(sheet.getName() + " is missing columns: " + missing.join(", "));
      return map;
    };

    // Align the seeded production-posting flag with the backend and dashboard.
    const soSheet = ss.getSheetByName("SALES_ORDERS");
    const soMap = requireColumns(soSheet, ["SO_NUMBER", "POSTED_TO_PRODUCTION"]);
    const salesOrders = read("SALES_ORDERS");
    const productionPostedRows = salesOrders.filter(r =>
      String(r.SO_NUMBER || "").indexOf("SO-DEMO-") === 0 &&
      ["TRUE", "YES", "1"].includes(String(r.POSTED_TO_PRODUCTION || "").trim().toUpperCase())
    );
    // Writes are deferred until all safety checks below have passed.

    // Normalize the Phase 2 ON-TIME label to the canonical ON_TIME value.
    const completionSheet = ss.getSheetByName("PRODUCTION_COMPLETION_BATCHES");
    const completionMap = requireColumns(completionSheet, ["BATCH_ID", "CLASSIFICATION"]);
    const completionRows = read("PRODUCTION_COMPLETION_BATCHES");
    const normalizedCompletionRows = completionRows.filter(r =>
      String(r.BATCH_ID || "").indexOf("PCB-DEMO2-") === 0 &&
      ["ON-TIME", "ONTIME"].includes(String(r.CLASSIFICATION || "").trim().toUpperCase())
    );
    // Writes are deferred until all safety checks below have passed.

    const rfSheet = ss.getSheetByName("REVOLVING_FUND_TRANSACTIONS");
    const rfRows = read("REVOLVING_FUND_TRANSACTIONS");
    const rfMap = requireColumns(rfSheet, ["TRANSACTION_ID", "TRANSACTION_TYPE"]);
    const rfExpenses = rfRows.filter(r =>
      String(r.TRANSACTION_ID || "").indexOf("RFTXN-DEMO2-") === 0 &&
      String(r.TRANSACTION_TYPE || "").trim().toUpperCase() === "EXPENSE"
    );
    const rfDirectExpenses = rfRows.filter(r =>
      String(r.TRANSACTION_ID || "").indexOf("RFTXN-DEMO2-") === 0 &&
      String(r.TRANSACTION_TYPE || "").trim().toUpperCase() === "DIRECT EXPENSE"
    );
    const rfReplenishments = rfRows.filter(r =>
      String(r.TRANSACTION_ID || "").indexOf("RFTXN-DEMO2-") === 0 &&
      String(r.TRANSACTION_TYPE || "").trim().toUpperCase() === "REPLENISHMENT"
    );
    if (rfExpenses.length + rfDirectExpenses.length !== 15 || rfReplenishments.length !== 3) {
      throw new Error("Safety check failed: expected 15 seeded RF expense rows (EXPENSE or already repaired DIRECT EXPENSE) and 3 replenishment rows; found " +
        rfExpenses.length + " EXPENSE, " + rfDirectExpenses.length + " DIRECT EXPENSE, and " + rfReplenishments.length + " REPLENISHMENT. No RF rows were changed.");
    }

    const creditSheet = ss.getSheetByName("CUSTOMER_CREDITS");
    const creditTxnSheet = ss.getSheetByName("CUSTOMER_CREDIT_TRANSACTIONS");
    const paymentSheet = ss.getSheetByName("PAYMENTS");
    const creditMap = requireColumns(creditSheet, ["CUSTOMER_ID", "AVAILABLE_CREDIT", "CREDIT_BALANCE"]);
    const txnMap = requireColumns(creditTxnSheet, ["CREDIT_TXN_ID", "CUSTOMER_ID", "TXN_TYPE", "AMOUNT", "REMARKS", "PAYMENT_ID", "PAYMENT_NO"]);
    requireColumns(paymentSheet, ["PAYMENT_ID", "PAYMENT_NO", "SO_NUMBER", "CUSTOMER_ID", "CREDIT_AMOUNT", "PAYMENT_STATUS", "REMARKS"]);

    const credits = read("CUSTOMER_CREDITS");
    const oldOpeningTxns = read("CUSTOMER_CREDIT_TRANSACTIONS").filter(r =>
      String(r.CREDIT_TXN_ID || "").indexOf("CRTXN-DEMO2-") === 0 &&
      String(r.TXN_TYPE || "").trim().toUpperCase() === "CREDIT_ADDED" &&
      String(r.REMARKS || "").trim() === "DEMO OPENING CUSTOMER CREDIT"
    );
    if (credits.length !== 8 || oldOpeningTxns.length > 6) {
      throw new Error("Safety check failed: expected 8 seeded credit accounts and no more than 6 remaining synthetic opening-credit rows; found " +
        credits.length + " accounts and " + oldOpeningTxns.length + " opening rows. No credit rows were changed.");
    }

    const customers = read("CUSTOMERS");
    if (!customers.length || !salesOrders.length) {
      throw new Error("DEMO Customers or Sales Orders are missing. No credit repair was performed.");
    }
    const existingPayments = read("PAYMENTS");
    const repairRemarkPrefix = "DEMO CREDIT REPAIR V1";
    const creditTargets = oldOpeningTxns.map((txn, index) => {
      const customerId = String(txn.CUSTOMER_ID || "").trim();
      const creditAmount = Math.round(Number(txn.AMOUNT || 0) * 100) / 100;
      if (!customerId || !(creditAmount > 0)) throw new Error("Invalid seeded credit row: " + txn.CREDIT_TXN_ID);
      const existing = existingPayments.find(p =>
        String(p.CUSTOMER_ID || "").trim() === customerId &&
        String(p.REMARKS || "").indexOf(repairRemarkPrefix) === 0
      );
      const so = salesOrders.find(s =>
        String(s.CUSTOMER_ID || "").trim() === customerId &&
        String(s.STATUS || "").trim().toUpperCase() !== "CANCELLED"
      );
      if (!existing && !so) throw new Error("No active DEMO Sales Order found for customer " + customerId);
      if (!existing && typeof createPayment !== "function") throw new Error("createPayment() is unavailable. Include the current Payments.gs file.");
      return { txn: txn, customerId: customerId, creditAmount: creditAmount, existingPayment: existing || null, so: so || null, index: index };
    });

    // Validate the payment rows and all target SO balances before any writes.
    creditTargets.forEach(target => {
      if (target.existingPayment) {
        if (!(Number(target.existingPayment.CREDIT_AMOUNT || 0) > 0)) {
          throw new Error("A prior repair payment exists but has no overpayment credit for customer " + target.customerId);
        }
        return;
      }
      const total = Number(_finSoTotal_(target.so));
      const previous = Number(_finPaidForSO_(String(target.so.SO_NUMBER || "")));
      if (!isFinite(total) || !isFinite(previous) || total < 0) {
        throw new Error("Unable to calculate DEMO Sales Order balance for " + target.so.SO_NUMBER);
      }
    });

    // Apply safe DEMO-only schema/value repairs after all preflight checks pass.
    productionPostedRows.forEach(r => soSheet.getRange(r.__rowIndex, soMap.POSTED_TO_PRODUCTION).setValue("POSTED"));
    normalizedCompletionRows.forEach(r => completionSheet.getRange(r.__rowIndex, completionMap.CLASSIFICATION).setValue("ON_TIME"));

    // First fix the seeded RF expense type. The 3 replenishment marker rows are preserved.
    rfExpenses.forEach(r => rfSheet.getRange(r.__rowIndex, rfMap.TRANSACTION_TYPE).setValue("Direct Expense"));

    // Create authentic overpayment payments. Existing repair payments are reused on retry.
    const createdPaymentNos = [];
    creditTargets.forEach(target => {
      let payment = target.existingPayment;
      if (!payment) {
        const so = target.so;
        const total = Number(_finSoTotal_(so));
        const previous = Number(_finPaidForSO_(String(so.SO_NUMBER || "")));
        const remaining = Math.max(0, Math.round((total - previous) * 100) / 100);
        const paymentAmount = Math.round((remaining + target.creditAmount) * 100) / 100;
        const invoice = read("INVOICES").find(inv => String(inv.SO_NUMBER || "") === String(so.SO_NUMBER || ""));
        const result = createPayment({
          soNumber: String(so.SO_NUMBER || ""),
          currentPayment: paymentAmount,
          paymentType: "FULL_PAYMENT",
          paymentStatus: "RECEIVED",
          paymentMethod: "BANK TRANSFER",
          paymentDate: new Date(),
          invoiceNo: invoice ? String(invoice.INVOICE_NO || "") : "",
          receiptType: "OR",
          receiptNo: "DEMO-OR-CREDIT-" + String(target.index + 1).padStart(2, "0"),
          referenceNo: "DEMO-OVERPAYMENT-" + String(target.index + 1).padStart(2, "0"),
          createdBy: "DEMO DATA REPAIR",
          remarks: repairRemarkPrefix + " | Overpayment for " + String(so.SO_NUMBER || "") + " | DEMO ONLY"
        });
        if (!result || !result.success || !(Number(result.creditAmount || 0) > 0)) {
          throw new Error("Could not create a linked overpayment payment for " + String(so.SO_NUMBER || ""));
        }
        payment = result.payment;
      }
      createdPaymentNos.push(String(payment.PAYMENT_NO || ""));
    });

    // Remove only the six known synthetic opening-credit rows, after linked payments exist.
    const currentTxnRows = read("CUSTOMER_CREDIT_TRANSACTIONS");
    const staleRows = currentTxnRows.filter(r =>
      String(r.CREDIT_TXN_ID || "").indexOf("CRTXN-DEMO2-") === 0 &&
      String(r.TXN_TYPE || "").trim().toUpperCase() === "CREDIT_ADDED" &&
      String(r.REMARKS || "").trim() === "DEMO OPENING CUSTOMER CREDIT"
    ).map(r => r.__rowIndex).sort((a, b) => b - a);
    staleRows.forEach(rowIndex => creditTxnSheet.deleteRow(rowIndex));

    // Reconcile both legacy balance columns to the remaining transaction ledger.
    const ledger = read("CUSTOMER_CREDIT_TRANSACTIONS");
    const totalsByCustomer = {};
    ledger.forEach(r => {
      const id = String(r.CUSTOMER_ID || "").trim();
      if (!id) return;
      totalsByCustomer[id] = Math.round(((totalsByCustomer[id] || 0) + Number(r.AMOUNT || 0)) * 100) / 100;
    });
    const currentCredits = read("CUSTOMER_CREDITS");
    currentCredits.forEach(r => {
      const id = String(r.CUSTOMER_ID || "").trim();
      const balance = Math.max(0, Number(totalsByCustomer[id] || 0));
      creditSheet.getRange(r.__rowIndex, creditMap.AVAILABLE_CREDIT).setValue(balance);
      creditSheet.getRange(r.__rowIndex, creditMap.CREDIT_BALANCE).setValue(balance);
      if (creditMap.UPDATED_AT) creditSheet.getRange(r.__rowIndex, creditMap.UPDATED_AT).setValue(new Date());
    });

    // Final integrity checks: six actual overpayment payments and matching ledger entries.
    const finalPayments = read("PAYMENTS").filter(p =>
      String(p.REMARKS || "").indexOf(repairRemarkPrefix) === 0 &&
      Number(p.CREDIT_AMOUNT || 0) > 0 &&
      ["RECEIVED", "PAID", "CONFIRMED", "COMPLETED", "POSTED"].indexOf(String(p.PAYMENT_STATUS || "").toUpperCase()) >= 0
    );
    const finalLedger = read("CUSTOMER_CREDIT_TRANSACTIONS").filter(t =>
      String(t.TXN_TYPE || "").toUpperCase() === "OVERPAYMENT_CREDIT" &&
      String(t.REMARKS || "").indexOf("Excess from payment ") === 0
    );
    if (finalPayments.length < 6 || finalLedger.filter(t => finalPayments.some(p => String(p.PAYMENT_ID) === String(t.PAYMENT_ID))).length < 6) {
      throw new Error("Repair wrote data but the final payment-to-credit integrity check did not pass. Review the DEMO sheets before retrying.");
    }

    // Verify the DEMO records still point to the same Sales Orders, DRs and SO items.
    const finalSalesOrders = read("SALES_ORDERS");
    const soIds = new Set(finalSalesOrders.map(r => String(r.SO_ID || "").trim()).filter(Boolean));
    const soNumbers = new Set(finalSalesOrders.map(r => String(r.SO_NUMBER || "").trim()).filter(Boolean));
    const soItemRows = read("SALES_ORDER_ITEMS");
    const soItemIds = new Set(soItemRows.map(r => String(r.SO_ITEM_ID || "").trim()).filter(Boolean));
    const drRows = read("DELIVERY_RECEIPTS");
    const drIds = new Set(drRows.map(r => String(r.DR_ID || "").trim()).filter(Boolean));
    const invoiceRows = read("INVOICES");
    const invoiceIds = new Set(invoiceRows.map(r => String(r.INVOICE_ID || "").trim()).filter(Boolean));
    const linkAudit = {
      salesOrderItems: soItemRows.filter(r => soIds.has(String(r.SO_ID || "").trim()) && soNumbers.has(String(r.SO_NUMBER || "").trim())).length,
      deliveryReceipts: drRows.filter(r => soIds.has(String(r.SO_ID || "").trim()) && soNumbers.has(String(r.SO_NUMBER || "").trim())).length,
      deliveryReceiptItems: read("DELIVERY_RECEIPT_ITEMS").filter(r => drIds.has(String(r.DR_ID || "").trim()) && soItemIds.has(String(r.SO_ITEM_ID || "").trim())).length,
      invoices: invoiceRows.filter(r => soIds.has(String(r.SO_ID || "").trim()) && drIds.has(String(r.DR_ID || "").trim())).length,
      invoiceItems: read("INVOICE_ITEMS").filter(r => invoiceIds.has(String(r.INVOICE_ID || "").trim())).length,
      payments: read("PAYMENTS").filter(r => soIds.has(String(r.SO_ID || "").trim()) && (!r.INVOICE_ID || invoiceIds.has(String(r.INVOICE_ID || "").trim()))).length,
      fleetDeliveries: read("DELIVERIES").filter(r => soIds.has(String(r.SO_ID || "").trim()) && soNumbers.has(String(r.SO_NUMBER || "").trim())).length,
      drMonitoring: read("DR_MONITORING").filter(r => drIds.has(String(r.DR_ID || "").trim()) && soNumbers.has(String(r.SO_NUMBER || "").trim())).length,
      productionProgress: read("PRODUCTION_PROGRESS").filter(r => soItemIds.has(String(r.SO_ITEM_ID || "").trim()) && soNumbers.has(String(r.SO_NUMBER || "").trim())).length,
      productionCompletionBatches: read("PRODUCTION_COMPLETION_BATCHES").filter(r => soItemIds.has(String(r.SO_ITEM_ID || "").trim()) && soNumbers.has(String(r.SO_NUMBER || "").trim())).length
    };

    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "Asia/Manila", "yyyy-MM-dd HH:mm:ss");
    const result = {
      success: true,
      environment: "DEMO",
      database: "DEMO GEMCOR",
      revolvingFundExpenseRowsFixed: rfExpenses.length,
      revolvingFundExpenseRowsReady: rfExpenses.length + rfDirectExpenses.length,
      preservedReplenishmentRows: rfReplenishments.length,
      productionSalesOrdersMarkedPosted: productionPostedRows.length,
      productionCompletionLabelsNormalized: normalizedCompletionRows.length,
      overpaymentPaymentsCreatedOrReused: finalPayments.length,
      linkedOverpaymentCreditLedgerRows: 6,
      removedSyntheticOpeningCreditRows: staleRows.length,
      paymentNumbers: createdPaymentNos,
      relationshipAudit: linkAudit,
      completedAt: stamp
    };
    if (typeof touchSyncVersion === "function") touchSyncVersion();
    props.setProperty(markerKey, JSON.stringify(result));
    Logger.log(JSON.stringify(result));
    return result;
  } catch (error) {
    Logger.log("DEMO DATA REPAIR FAILED: " + error.message);
    throw error;
  } finally {
    props.deleteProperty(runningKey);
  }
}
