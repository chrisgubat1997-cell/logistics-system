/**
 * LOGIS-TECH DEMO DATA SEEDER
 * Run manually from Apps Script: seedDemoData
 * Writes ONLY to the configured DEMO GEMCOR operational spreadsheet.
 */
function seedDemoData() {
  if (getDatabaseEnvironment_() !== "DEMO") {
    throw new Error("Blocked: switch the global database environment to DEMO before running this seeder.");
  }
  const targetId = String(CONFIG.DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID || "");
  if (!targetId || targetId !== getOperationalDatabaseId_("GREENMETAL")) {
    throw new Error("Blocked: DEMO GEMCOR database ID validation failed.");
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const batchKey = "LOGISTECH_DEMO_SEED_BATCH_V1";
    if (props.getProperty(batchKey)) {
      throw new Error("Demo seed data has already been generated (batch " + props.getProperty(batchKey) + "). No rows were added.");
    }
    const ss = SpreadsheetApp.openById(targetId);
    const required = [
      "CUSTOMERS","SALES_ORDERS","SALES_ORDER_ITEMS","PRODUCTION_PROGRESS",
      "DELIVERY_RECEIPTS","DELIVERY_RECEIPT_ITEMS","INVOICES","INVOICE_ITEMS",
      "PAYMENTS","REQUESTS_MASTER","LIQUIDATION_MASTER","LIQUIDATION_DETAILS"
    ];
    const sheets = {};
    required.forEach(function(name) {
      const sh = ss.getSheetByName(name);
      if (!sh) throw new Error("Required DEMO sheet is missing: " + name);
      const headers = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(function(v){return String(v || "").trim();});
      if (!headers.some(Boolean)) throw new Error("Missing headers in DEMO sheet: " + name);
      sheets[name] = { sheet: sh, headers: headers };
    });
    // Avoid mixing a generated sample set with pre-existing operational data.
    ["CUSTOMERS","SALES_ORDERS","SALES_ORDER_ITEMS","DELIVERY_RECEIPTS","DELIVERY_RECEIPT_ITEMS","INVOICES","INVOICE_ITEMS","PAYMENTS","REQUESTS_MASTER","LIQUIDATION_MASTER","LIQUIDATION_DETAILS"].forEach(function(name) {
      const sh = sheets[name].sheet;
      if (sh.getLastRow() > 1) throw new Error("Seeder stopped: " + name + " already contains records. Clear/backup the DEMO sample data first or use a fresh DEMO copy.");
    });
    const now = new Date();
    const stamp = Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyyMMdd-HHmmss");
    const actor = "DEMO SEEDER";
    const makeId = function(prefix, n) { return prefix + "-DEMO-" + stamp + "-" + String(n).padStart(3,"0"); };
    const add = function(name, records) {
      if (!records.length) return;
      const meta = sheets[name], headers = meta.headers;
      const rows = records.map(function(obj) { return headers.map(function(h){return h && obj[h] !== undefined ? obj[h] : "";}); });
      meta.sheet.getRange(meta.sheet.getLastRow()+1,1,rows.length,headers.length).setValues(rows);
    };
    const dateAgo = function(days) { const d = new Date(now); d.setDate(d.getDate()-days); return d; };
    const money = function(n) { return Math.round(n*100)/100; };
    const customerNames = [
      "Northstar Industrial Supply","PrimeBuild Construction Corp.","Apex Electrical Systems","Metroline Properties Inc.","Summit Engineering Works",
      "BluePeak Infrastructure","Crownfield Development Corp.","Vertex Power Solutions","Harborview Projects Inc.","Pioneer Technical Services"
    ];
    const customers = customerNames.map(function(name,i) {
      const id=makeId("CUS",i+1);
      return {CUSTOMER_ID:id,CLIENT_NAME:name,ATTENTION:["Purchasing Department","Engr. Marco Reyes","Ms. Angela Cruz","Project Management Office"][i%4],
        TIN:"000-"+String(100+i)+"-000",BILLING_ADDRESS:["Quezon City","Makati City","Pasig City","Bulacan"][i%4]+", Philippines",
        DELIVERY_ADDRESS:["Project Site A","Main Warehouse","Project Site B","Central Receiving Area"][i%4]+", Philippines",
        CONTACT_NUMBER:"09"+String(170000000+i).padStart(9,"0"),EMAIL:"purchasing"+(i+1)+"@example.com",STATUS:"ACTIVE",
        CREATED_AT:now,UPDATED_AT:now,CREDIT_LIMIT:500000,CREDIT_TERMS:"30 DAYS",CREDIT_STATUS:"ACTIVE",CREDIT_REMARKS:"DEMO SAMPLE DATA"};
    });
    add("CUSTOMERS",customers);
    const products=[
      {name:"LED Streetlight Assembly 100W",desc:"Complete LED streetlight assembly",unit:"ASSY",price:12500},
      {name:"Electrical Control Panel",desc:"Fabricated electrical control panel",unit:"UNIT",price:38500},
      {name:"Power Distribution Box",desc:"Power distribution enclosure",unit:"UNIT",price:18750},
      {name:"High Mast Lighting Set",desc:"High mast lighting set",unit:"SET",price:92500},
      {name:"Cable Tray Assembly",desc:"Hot-dip galvanized cable tray",unit:"LOT",price:6400}
    ];
    const sos=[], soItems=[], production=[], drs=[], drItems=[], invoices=[], invoiceItems=[], payments=[];
    for(let i=0;i<25;i++) {
      const c=customers[i%customers.length], p1=products[i%products.length], p2=products[(i+2)%products.length];
      const soId=makeId("SOID",i+1), soNo="SO-DEMO-"+String(i+1).padStart(4,"0"), joNo="JO-DEMO-"+String(i+1).padStart(4,"0");
      const created=dateAgo(60-i*2), rdd=dateAgo(25-i);
      const q1=10+(i%8)*5, q2=5+(i%5)*3, a1=money(q1*p1.price), a2=money(q2*p2.price), subtotal=a1+a2, vat=money(subtotal*0.12), total=money(subtotal+vat);
      const soStatus=["POSTED","IN PROGRESS","PARTIALLY DELIVERED","COMPLETED","APPROVED"][i%5];
      sos.push({SO_ID:soId,SO_NUMBER:soNo,DATE_CREATION:created,CUSTOMER_ID:c.CUSTOMER_ID,CLIENT_NAME:c.CLIENT_NAME,ATTENTION:c.ATTENTION,
        BILLING_ADDRESS:c.BILLING_ADDRESS,DELIVERY_ADDRESS:c.DELIVERY_ADDRESS,PROJECT:"DEMO PROJECT "+String(i+1).padStart(2,"0"),TIN:c.TIN,
        PO_NUMBER:"PO-DEMO-"+String(i+1).padStart(4,"0"),TERMS:"30 DAYS",SALES_ENGINEER:["Engr. Santos","Engr. Reyes","Engr. Cruz"][i%3],
        JOB_ORDER:joNo,SUBTOTAL:subtotal,DISCOUNT:0,VATABLE:subtotal,VAT_RATE:0.12,VAT_AMOUNT:vat,GRAND_TOTAL:total,STATUS:soStatus,
        CREATED_BY:actor,CREATED_AT:created,UPDATED_AT:now,REQUIRED_DELIVERY_DATE:rdd,RDD_ORIGINAL_DATE:rdd,
        POSTED_TO_PRODUCTION:"POSTED",PRODUCTION_POSTED_AT:created,PRODUCTION_POSTED_BY:actor});
      [[p1,q1,a1,1],[p2,q2,a2,2]].forEach(function(x,j){
        const itemId=makeId("SOITEM",i*2+j+1);
        soItems.push({SO_ITEM_ID:itemId,SO_ID:soId,SO_NUMBER:soNo,ITEM_NUMBER:String(j+1),ITEM_NAME:x[0].name,DESCRIPTION:x[0].desc,QTY:x[1],UNIT:x[0].unit,UNIT_PRICE:x[0].price,AMOUNT:x[2],TOTAL:x[2],CREATED_AT:created});
        const completed=i%5===3?x[1]:i%5===2?Math.floor(x[1]*0.6):i%5===1?Math.floor(x[1]*0.3):Math.floor(x[1]*0.1);
        production.push({SO_ITEM_ID:itemId,SO_NUMBER:soNo,JO_NUMBER:joNo,ITEM_NUMBER:String(j+1),ITEM_NAME:x[0].name,ORDERED_QTY:x[1],COMPLETED_QTY:completed,
          ONGOING_QTY:Math.max(0,x[1]-completed),ON_HOLD_QTY:i%7===0?1:0,REMARKS:"DEMO PRODUCTION SAMPLE",UPDATED_AT:now,UPDATED_BY:actor,COMPLETED_DATE:i%5===3?dateAgo(2):""});
      });
      if(i<20) {
        const drId=makeId("DRID",i+1), drNo="DR-DEMO-"+String(i+1).padStart(4,"0"), drDate=dateAgo(18-i);
        const ratio=i%4===0?1:i%4===1?0.5:0.75, drTotal=money((a1+a2)*ratio);
        drs.push({DR_ID:drId,DR_NUMBER:drNo,SO_ID:soId,SO_NUMBER:soNo,CUSTOMER_ID:c.CUSTOMER_ID,CLIENT_NAME:c.CLIENT_NAME,
          SALES_ENGINEER:["Engr. Santos","Engr. Reyes","Engr. Cruz"][i%3],ATTENTION:c.ATTENTION,TIN:c.TIN,PO_NUMBER:"PO-DEMO-"+String(i+1).padStart(4,"0"),
          PAYMENT_TERMS:"30 DAYS",JOB_ORDER:joNo,BILLING_ADDRESS:c.BILLING_ADDRESS,PROJECT:"DEMO PROJECT "+String(i+1).padStart(2,"0"),
          DELIVERY_ADDRESS:c.DELIVERY_ADDRESS,DATE_OF_TRANSFER:drDate,STATUS:"SAVED",CREATED_BY:actor,CREATED_AT:drDate,UPDATED_AT:now,DR_TOTAL:drTotal});
        [0,1].forEach(function(j){
          const item=soItems[i*2+j], q=Number(item.QTY), delivered=Math.max(1,Math.floor(q*ratio));
          drItems.push({DR_ITEM_ID:makeId("DRITEM",i*2+j+1),DR_ID:drId,DR_NUMBER:drNo,SO_ITEM_ID:item.SO_ITEM_ID,ITEM_NUMBER:item.ITEM_NUMBER,
            ITEM_NAME:item.ITEM_NAME,ITEM_DESCRIPTION:item.DESCRIPTION,UNIT:item.UNIT,TOTAL_ORDER:q,SO_QTY:q,TOTAL_DELIVERED:0,DELIVERED_QTY:delivered,
            BALANCE:q-delivered,PICK_QTY:delivered,REMARKS:"DEMO SAMPLE DELIVERY",CREATED_AT:drDate,UNIT_PRICE:item.UNIT_PRICE,DR_AMOUNT:money(delivered*item.UNIT_PRICE)});
        });
      }
      if(i<20) {
        const invId=makeId("INVID",i+1), invNo="INV-DEMO-"+String(i+1).padStart(4,"0"), invTotal=total;
        invoices.push({INVOICE_ID:invId,INVOICE_NO:invNo,INVOICE_DATE:dateAgo(15-i),SI_NO:"SI-DEMO-"+String(i+1).padStart(4,"0"),
          SO_ID:soId,SO_NUMBER:soNo,DR_ID:i<20?makeId("DRID",i+1):"",DR_NUMBER:"DR-DEMO-"+String(i+1).padStart(4,"0"),
          PO_NUMBER:"PO-DEMO-"+String(i+1).padStart(4,"0"),TERMS:"30 DAYS",SALES_ENGINEER:"DEMO SALES",CUSTOMER_ID:c.CUSTOMER_ID,CLIENT_NAME:c.CLIENT_NAME,
          BILLING_ADDRESS:c.BILLING_ADDRESS,TIN:c.TIN,PROJECT:"DEMO PROJECT "+String(i+1).padStart(2,"0"),EWT_TYPE:"",EWT_RATE:0,EWT_AMOUNT:0,
          TOTAL_SALES:invTotal,NET_OF_VAT:subtotal,VAT:vat,AMOUNT_DUE:invTotal,FINAL_AMOUNT_DUE:invTotal,STATUS:i%4===0?"PAID":"ISSUED",
          CREATED_BY:actor,CREATED_AT:now,UPDATED_AT:now});
        [0,1].forEach(function(j){const item=soItems[i*2+j];invoiceItems.push({INVOICE_ITEM_ID:makeId("INVITEM",i*2+j+1),INVOICE_ID:invId,INVOICE_NO:invNo,
          ITEM_NO:item.ITEM_NUMBER,DESCRIPTION:item.ITEM_NAME,QTY_INVOICE:item.QTY,UNIT:item.UNIT,UNIT_PRICE:item.UNIT_PRICE,TOTAL_AMOUNT:item.TOTAL,CREATED_AT:now});});
        if(i<15) {
          const paid=i%4===0?invTotal:money(invTotal*0.3);
          payments.push({PAYMENT_ID:makeId("PAYID",i+1),PAYMENT_NO:"PAY-DEMO-"+String(i+1).padStart(4,"0"),PAYMENT_DATE:dateAgo(8-i),
            SO_ID:soId,SO_NUMBER:soNo,CUSTOMER_ID:c.CUSTOMER_ID,CLIENT_NAME:c.CLIENT_NAME,PROJECT:"DEMO PROJECT "+String(i+1).padStart(2,"0"),
            INVOICE_ID:invId,INVOICE_NO:invNo,SI_NO:"SI-DEMO-"+String(i+1).padStart(4,"0"),DR_ID:makeId("DRID",i+1),DR_NUMBER:"DR-DEMO-"+String(i+1).padStart(4,"0"),
            PAYMENT_METHOD:"BANK TRANSFER",PAYMENT_STATUS:"RECEIVED",SO_TOTAL:invTotal,REQUIRED_DP:money(invTotal*0.3),PREVIOUS_PAID:0,CURRENT_PAYMENT:paid,
            TOTAL_PAID:paid,REMAINING_BALANCE:money(invTotal-paid),RECEIPT_TYPE:"OR",RECEIPT_NO:"OR-DEMO-"+String(i+1).padStart(4,"0"),
            REFERENCE_NO:"REF-DEMO-"+String(i+1).padStart(4,"0"),REMARKS:"DEMO SAMPLE PAYMENT",CREATED_BY:actor,CREATED_AT:now,UPDATED_AT:now,
            SO_APPLIED_AMOUNT:paid,CREDIT_ADDED:0,CREDIT_APPLIED:0,CREDIT_AMOUNT:0,PAYMENT_TYPE:i%4===0?"FULL_PAYMENT":"DOWN_PAYMENT",
            CASH_APPLIED_AMOUNT:paid,CUSTOMER_CREDIT_APPLIED:0});
        }
      }
    }
    add("SALES_ORDERS",sos); add("SALES_ORDER_ITEMS",soItems); add("PRODUCTION_PROGRESS",production);
    add("DELIVERY_RECEIPTS",drs); add("DELIVERY_RECEIPT_ITEMS",drItems); add("INVOICES",invoices); add("INVOICE_ITEMS",invoiceItems); add("PAYMENTS",payments);
    const reqs=[], liqs=[], liqDetails=[];
    const depts=["LOGISTICS","SALES","PRODUCTION","FINANCE","PROCUREMENT"];
    for(let i=0;i<15;i++){
      const id=makeId("REQID",i+1), no="REQ-DEMO-"+String(i+1).padStart(4,"0"), amount=2500+(i*1375);
      const released=i<10, status=i<5?"APPROVED":i<10?"RELEASED":"SUBMITTED";
      reqs.push({REQUEST_ID:id,REQUEST_NO:no,REQUEST_DATE:dateAgo(20-i),REQUESTOR_USER_ID:"DEMO-SEED-USER",REQUESTOR_NAME:"DEMO SAMPLE USER",
        REQUESTOR_EMAIL:"demo.user@example.com",COMPANY:"GREENMETAL",DEPARTMENT:depts[i%depts.length],REQUEST_TYPE:i<10?"CASH ADVANCE (CA)":"REQUEST FOR PAYMENT",
        TYPE_OF_REQUEST:i%2===0?"Operational Expense":"Project Expense",SUPPLIER_PAYEE:["Local Transport","Office Supplies Vendor","Project Site Supplier"][i%3],
        AMOUNT:amount,DETAILS_PURPOSE:"DEMO SAMPLE REQUEST - "+depts[i%depts.length],SO_NUMBER:i<10?"SO-DEMO-"+String(i+1).padStart(4,"0"):"",
        CLIENT_NAME:customerNames[i%10],PROJECT_CLASS:"PROJECT",DATE_NEEDED:dateAgo(10-i),APPROVING_HEAD:"Department Head",STATUS:status,
        APPROVED_AMOUNT:released?amount:"",APPROVED_DATE:released?dateAgo(12-i):"",RELEASED_DATE:i<5?dateAgo(9-i):"",CREATED_AT:now,UPDATED_AT:now});
      if(i<10){
        const liqId=makeId("LIQID",i+1), liqNo="LIQ-DEMO-"+String(i+1).padStart(4,"0"), expense=money(amount*(i%3===0?0.8:0.95));
        liqs.push({LIQUIDATION_ID:liqId,LIQUIDATION_NO:liqNo,REQUEST_ID:id,REQUEST_NO:no,REQUESTOR_USER_ID:"DEMO-SEED-USER",
          REQUESTOR_NAME:"DEMO SAMPLE USER",COMPANY:"GREENMETAL",DEPARTMENT:depts[i%depts.length],APPROVED_CA_AMOUNT:amount,TOTAL_EXPENSES:expense,
          CASH_RETURNED:money(Math.max(0,amount-expense)),EXCESS_AMOUNT:0,LIQUIDATION_DATE:dateAgo(3),REMARKS:"DEMO SAMPLE LIQUIDATION",
          STATUS:i<4?"APPROVED":"SUBMITTED",REVIEWED_BY:i<4?"DEMO ADMIN":"",REVIEWED_AT:i<4?now:""});
        liqDetails.push({EXPENSE_ID:makeId("EXP",i+1),LIQUIDATION_ID:liqId,EXPENSE_DATE:dateAgo(3),RECEIPT_NO:"OR-DEMO-LIQ-"+String(i+1).padStart(3,"0"),
          DESCRIPTION:"Transportation / project operating expense",AMOUNT:expense,ATTACHMENT_NO:""});
      }
    }
    add("REQUESTS_MASTER",reqs); add("LIQUIDATION_MASTER",liqs); add("LIQUIDATION_DETAILS",liqDetails);
    const result={batch:stamp,customers:customers.length,salesOrders:sos.length,salesOrderItems:soItems.length,productionProgress:production.length,
      deliveryReceipts:drs.length,deliveryReceiptItems:drItems.length,invoices:invoices.length,invoiceItems:invoiceItems.length,
      payments:payments.length,requests:reqs.length,liquidations:liqs.length,liquidationDetails:liqDetails.length};
    props.setProperty(batchKey,stamp);
    Logger.log(JSON.stringify(result));
    return result;
  } finally {
    lock.releaseLock();
  }
}
