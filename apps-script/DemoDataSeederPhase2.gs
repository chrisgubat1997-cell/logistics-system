/**
 * LOGIS-TECH DEMO PHASE 2 SEEDER
 * Run manually: seedDemoAdditionalData
 * Preserves Phase 1 records and writes only to configured DEMO GEMCOR database.
 */
function seedDemoAdditionalData() {
  if (getDatabaseEnvironment_() !== "DEMO") throw new Error("Blocked: DEMO environment is required.");
  const dbId = String(CONFIG.DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID || "");
  if (!dbId || dbId !== getOperationalDatabaseId_("GREENMETAL")) throw new Error("Blocked: DEMO database validation failed.");
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const marker = "LOGISTECH_DEMO_PHASE2_SEED_V1";
    if (props.getProperty(marker)) throw new Error("Phase 2 data already generated: " + props.getProperty(marker));
    const ss = SpreadsheetApp.openById(dbId);
    const names = ["DELIVERIES","DR_MONITORING","TRIP_TICKETS","FUEL_TRANSACTIONS","MAINTENANCE","VEHICLES",
      "REVOLVING_FUND_GROUPS","REVOLVING_FUND_TRANSACTIONS","CUSTOMER_CREDITS","CUSTOMER_CREDIT_TRANSACTIONS",
      "PRODUCTION_COMPLETION_BATCHES","INVOICE_SOURCE_REFERENCES","INVOICE_DR_LINKS","INVOICE_PAYMENT_LINKS",
      "MESSAGES_THREADS","MESSAGES","MESSAGES_READ_STATUS","MESSAGES_PARTICIPANTS","REQUEST_ATTACHMENTS",
      "SYSTEM_FEEDBACK","DOCUMENT_INDEX","ACTIVITY_LOG","SETTINGS"];
    const meta = {};
    const occupiedSheets = [];
    names.forEach(n => {
      const sh = ss.getSheetByName(n);
      if (!sh) throw new Error("Missing sheet: " + n);
      const headers = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(v => String(v || "").trim());
      if (!headers.some(Boolean)) throw new Error("Missing headers: " + n);
      const rows = sh.getLastRow() > 1 ? sh.getRange(2,1,sh.getLastRow()-1,headers.length).getValues() : [];
      const hasData = rows.some(r => r.some(v => v !== "" && v !== null));
      if (hasData) occupiedSheets.push(n);
      meta[n] = {sh, headers, hasData};
    });
    // Existing production completion batches are preserved and skipped.
    // Other occupied target sheets require relationship mapping before writing,
    // so stop safely rather than creating orphaned references.
    const unexpectedOccupied = occupiedSheets.filter(n => n !== "PRODUCTION_COMPLETION_BATCHES");
    if (unexpectedOccupied.length) {
      throw new Error("Phase 2 safely stopped before writing. These other target sheets already contain data: " +
        unexpectedOccupied.join(", ") + ". Existing rows were not changed.");
    }
    const read = n => {
      const sh = ss.getSheetByName(n), last = sh.getLastRow(), width = sh.getLastColumn();
      if (last < 2) return [];
      const h = sh.getRange(1,1,1,width).getValues()[0].map(v => String(v || "").trim());
      return sh.getRange(2,1,last-1,width).getValues().filter(r => r.some(v => v !== "" && v !== null))
        .map(r => Object.fromEntries(h.map((k,i) => [k,r[i]])));
    };
    const now = new Date(), stamp = Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyyMMdd-HHmmss");
    const id = (p,n) => p + "-DEMO2-" + stamp + "-" + String(n).padStart(3,"0");
    const ago = d => { const x = new Date(now); x.setDate(x.getDate()-d); return x; };
    const money = n => Math.round(Number(n || 0)*100)/100;
    const addedCounts = {};
    const skippedSheets = [];
    const add = (n, records) => {
      if (meta[n].hasData) {
        skippedSheets.push(n);
        addedCounts[n] = 0;
        return;
      }
      if (!records.length) { addedCounts[n] = 0; return; }
      const h = meta[n].headers;
      const rows = records.map(o => h.map(k => k && o[k] !== undefined ? o[k] : ""));
      meta[n].sh.getRange(meta[n].sh.getLastRow()+1,1,rows.length,h.length).setValues(rows);
      addedCounts[n] = rows.length;
    };
    const customers=read("CUSTOMERS"), sos=read("SALES_ORDERS"), soItems=read("SALES_ORDER_ITEMS");
    const drs=read("DELIVERY_RECEIPTS"), invoices=read("INVOICES"), payments=read("PAYMENTS");
    const reqs=read("REQUESTS_MASTER"), liqs=read("LIQUIDATION_MASTER"), progress=read("PRODUCTION_PROGRESS");
    if (!customers.length || !sos.length || !soItems.length || !drs.length || !invoices.length || !payments.length)
      throw new Error("Phase 1 base data is incomplete; verify Customers, SO, SO Items, DR, Invoice and Payments first.");
    const userSheet=SpreadsheetApp.openById(getUsersSpreadsheetId_()).getSheetByName("USERS");
    const uh=userSheet.getRange(1,1,1,userSheet.getLastColumn()).getValues()[0].map(String);
    const ur=userSheet.getLastRow()>1?userSheet.getRange(2,1,userSheet.getLastRow()-1,uh.length).getValues():[];
    const admin=ur.map(r=>Object.fromEntries(uh.map((k,i)=>[k,r[i]]))).find(u=>String(u.STATUS).toUpperCase()==="ACTIVE") || {};
    const userId=String(admin.USER_ID || "DEMO-ADMIN"), username=String(admin.USERNAME || "demo-admin");
    const fullName=String(admin.FULL_NAME || "DEMO ADMIN");
    const actor=fullName, company="GREENMETAL";
    const vehicles=[
      {VEHICLE_ID:id("VEH",1),VEHICLE_CODE:"DEMO-VAN-01",PLATE_NUMBER:"NDE-1001",VEHICLE_TYPE:"VAN",BRAND:"Toyota",MODEL:"HiAce",YEAR:2022,CURRENT_ODOMETER:48250,STATUS:"ACTIVE",ASSIGNED_DRIVER:"Juan Dela Cruz",CREATED_AT:ago(120),UPDATED_AT:now},
      {VEHICLE_ID:id("VEH",2),VEHICLE_CODE:"DEMO-TRK-01",PLATE_NUMBER:"NDE-1002",VEHICLE_TYPE:"TRUCK",BRAND:"Isuzu",MODEL:"N-Series",YEAR:2021,CURRENT_ODOMETER:76300,STATUS:"ACTIVE",ASSIGNED_DRIVER:"Pedro Santos",CREATED_AT:ago(120),UPDATED_AT:now},
      {VEHICLE_ID:id("VEH",3),VEHICLE_CODE:"DEMO-PU-01",PLATE_NUMBER:"NDE-1003",VEHICLE_TYPE:"PICKUP",BRAND:"Mitsubishi",MODEL:"L300",YEAR:2020,CURRENT_ODOMETER:91500,STATUS:"ACTIVE",ASSIGNED_DRIVER:"Ramon Reyes",CREATED_AT:ago(120),UPDATED_AT:now},
      {VEHICLE_ID:id("VEH",4),VEHICLE_CODE:"DEMO-VAN-02",PLATE_NUMBER:"NDE-1004",VEHICLE_TYPE:"VAN",BRAND:"Nissan",MODEL:"Urvan",YEAR:2019,CURRENT_ODOMETER:108200,STATUS:"MAINTENANCE",ASSIGNED_DRIVER:"Mario Cruz",CREATED_AT:ago(120),UPDATED_AT:now}
    ];
    add("VEHICLES",vehicles);
    const trips=Array.from({length:15},(_,i)=>{
      const v=vehicles[i%3], start=Number(v.CURRENT_ODOMETER)-((14-i)*35+20), km=28+(i%6)*17;
      return {TRIP_ID:id("TRIP",i+1),TRIP_TICKET_NO:"TT-DEMO-"+String(i+1).padStart(4,"0"),TRIP_DATE:ago(14-i),
        TRIP_SEQUENCE:i+1,VEHICLE_ID:v.VEHICLE_ID,VEHICLE_CODE:v.VEHICLE_CODE,DRIVER_ID:"DEMO-DRIVER-"+(i%3+1),
        DRIVER_NAME:["Juan Dela Cruz","Pedro Santos","Ramon Reyes"][i%3],START_KM:start,END_KM:start+km,TOTAL_KM:km,
        ORIGIN:"GEMCOR Warehouse",DESTINATION:["Bulacan Project Site","Quezon City","Makati City","Pasig City"][i%4],
        PURPOSE:"DEMO CUSTOMER DELIVERY / PICKUP",STATUS:i%5===0?"COMPLETED":"CLOSED",REMARKS:"DEMO SAMPLE TRIP",CREATED_BY:actor,CREATED_AT:ago(14-i),UPDATED_AT:now};
    });
    add("TRIP_TICKETS",trips);
    const deliveries=drs.map((d,i)=>{
      const so=sos.find(s=>String(s.SO_ID)===String(d.SO_ID))||sos[i%sos.length], trip=trips[i%trips.length], v=vehicles[i%3];
      const committed=d.DATE_OF_TRANSFER instanceof Date?d.DATE_OF_TRANSFER:ago(10-i);
      const actual=new Date(committed); actual.setDate(actual.getDate()+(i%5===0?2:i%5===1?-1:0));
      const delay=actual>committed;
      return {DELIVERY_ID:id("DEL",i+1),DELIVERY_NUMBER:"DEL-DEMO-"+String(i+1).padStart(4,"0"),SO_ID:d.SO_ID,SO_NUMBER:d.SO_NUMBER,
        CUSTOMER_ID:d.CUSTOMER_ID,CLIENT_NAME:d.CLIENT_NAME,PROJECT:d.PROJECT,VEHICLE_ID:v.VEHICLE_ID,VEHICLE_CODE:v.VEHICLE_CODE,
        TRIP_ID:trip.TRIP_ID,DATE_TRANSFER:committed,COMMITTED_DATE:committed,ACTUAL_DATE:actual,LEAD_TIME:Math.round((actual-committed)/86400000),
        DELIVERY_STATUS:delay?"DELAYED":"DELIVERED",DELAY_SOURCE:delay?"INTERNAL":"",DELAY_REASON:delay?"Vehicle dispatch delay":"",
        REMARKS:"DEMO LINKED DELIVERY",CREATED_BY:actor,CREATED_AT:d.CREATED_AT,UPDATED_AT:now};
    });
    add("DELIVERIES",deliveries);
    add("DR_MONITORING",drs.map((d,i)=>{const x=deliveries[i];return {DR_MONITORING_ID:id("DRMON",i+1),DR_ID:d.DR_ID,DR_NUMBER:d.DR_NUMBER,
      SO_ID:d.SO_ID,SO_NUMBER:d.SO_NUMBER,CLIENT_NAME:d.CLIENT_NAME,PROJECT:d.PROJECT,VEHICLE_ID:x.VEHICLE_ID,VEHICLE_CODE:x.VEHICLE_CODE,
      TRIP_ID:x.TRIP_ID,DATE_TRANSFER:x.DATE_TRANSFER,COMMITTED_DATE:x.COMMITTED_DATE,DATE_DELIVERED:x.ACTUAL_DATE,
      STATUS:x.DELIVERY_STATUS,DELAY_SOURCE:x.DELAY_SOURCE,DELAY_REASON:x.DELAY_REASON,REMARKS:"DEMO DELIVERY MONITORING",
      CREATED_AT:d.CREATED_AT,UPDATED_AT:now};}));
    add("FUEL_TRANSACTIONS",trips.slice(0,12).map((t,i)=>({FUEL_ID:id("FUEL",i+1),FUEL_DATE:t.TRIP_DATE,VEHICLE_ID:t.VEHICLE_ID,
      VEHICLE_CODE:t.VEHICLE_CODE,TRIP_ID:t.TRIP_ID,TRIP_TICKET_NO:t.TRIP_TICKET_NO,FUEL_STATION:["Petron","Shell","Caltex"][i%3],
      LITERS:25+(i%5)*5,AMOUNT:money((25+(i%5)*5)*62.5),ODOMETER:t.END_KM,FUEL_RECEIPT_NO:"FUEL-DEMO-"+String(i+1).padStart(4,"0"),
      REMARKS:"DEMO FUEL TRANSACTION",CREATED_BY:actor,CREATED_AT:t.TRIP_DATE,UPDATED_AT:now})));
    add("MAINTENANCE",vehicles.map((v,i)=>({MAINTENANCE_ID:id("MNT",i+1),MNT_REQUEST_NO:"MNT-DEMO-"+String(i+1).padStart(4,"0"),
      REQUEST_DATE:ago(30-i*4),REQUESTED_BY:actor,VEHICLE_CODE:v.VEHICLE_CODE,PLATE_NUMBER:v.PLATE_NUMBER,ODOMETER:v.CURRENT_ODOMETER,
      CLASSIFICATIONS:i===3?"REPAIR":"PREVENTIVE",SERVICE_CLASSIFICATION:i===3?"Engine / brake inspection":"Periodic PMS",
      REQUEST_DESCRIPTION:i===3?"Inspect brake and engine condition":"Change oil, filters and general inspection",ESTIMATED_COST:5000+i*1250,
      TARGET_COMPLETION_DATE:ago(20-i*3),STATUS:i===3?"IN PROGRESS":"COMPLETED",ACTUAL_COMPLETION_DATE:i===3?"":ago(18-i*3),
      FINAL_COST:i===3?"":4800+i*1100,CANCELLATION_REASON:"",REMARKS:"DEMO VEHICLE MAINTENANCE",CREATED_BY:actor,
      CREATED_AT:ago(30-i*4),UPDATED_AT:now,DEPARTMENT:"LOGISTICS",LAST_COMPLETION_DATE:ago(180)})));
    const groups=Array.from({length:3},(_,i)=>({REPLENISHMENT_NO:"RF-DEMO-"+String(i+1).padStart(4,"0"),PERIOD_FROM:ago(45-i*15),
      PERIOD_TO:ago(16-i*10),FUND_AMOUNT:20000,DEPARTMENT:"LOGISTICS",PROJECT_SOF:"GENERAL OPERATIONS",
      PREVIOUS_REPLENISHMENT:i?"RF-DEMO-"+String(i).padStart(4,"0"):"",STATUS:i===2?"FOR REPLENISHMENT":"REPLENISHED",
      CREATED_AT:ago(45-i*15),CREATED_BY:actor,CUSTODIAN:fullName}));
    add("REVOLVING_FUND_GROUPS",groups);
    add("REVOLVING_FUND_TRANSACTIONS",Array.from({length:18},(_,i)=>({TRANSACTION_ID:id("RFTXN",i+1),
      REPLENISHMENT_NO:groups[Math.floor(i/6)].REPLENISHMENT_NO,TRANSACTION_DATE:ago(42-i*2),
      TRANSACTION_TYPE:i%6===5?"REPLENISHMENT":"Direct Expense",PERSON:fullName,RELATED_CA_ID:i<10?(reqs[i]||{}).REQUEST_ID||"":"",
      AMOUNT:i%6===5?20000:650+(i%4)*275,CATEGORY:["Fuel","Toll Fee","Meals","Supplies","Parking","Replenishment"][i%6],
      DETAILS:"DEMO REVOLVING FUND TRANSACTION",SO_REFERENCE:sos[i%sos.length].SO_NUMBER,DOCUMENT_NO:"RF-DOC-DEMO-"+String(i+1).padStart(3,"0"),
      STATUS:"POSTED",CREATED_AT:ago(42-i*2),CREATED_BY:actor,PURPOSE:"Logistics operating expense",
      RETURN_AMOUNT:0,REIMBURSEMENT_AMOUNT:0})));
    const credits=customers.slice(0,8).map((c,i)=>({CREDIT_ID:id("CREDIT",i+1),CUSTOMER_ID:c.CUSTOMER_ID,CLIENT_NAME:c.CLIENT_NAME,
      AVAILABLE_CREDIT:money(5000+i*1250),CREATED_AT:ago(25),UPDATED_AT:now,CUSTOMER_NAME:c.CLIENT_NAME,CREDIT_BALANCE:money(5000+i*1250)}));
    add("CUSTOMER_CREDITS",credits);
    add("CUSTOMER_CREDIT_TRANSACTIONS",credits.slice(0,6).map((c,i)=>({CREDIT_TXN_ID:id("CRTXN",i+1),CUSTOMER_ID:c.CUSTOMER_ID,
      CLIENT_NAME:c.CLIENT_NAME,TXN_DATE:ago(12-i),TXN_TYPE:"CREDIT_ADDED",REFERENCE_NO:"CREDIT-DEMO-"+String(i+1).padStart(3,"0"),
      SO_NUMBER:sos[i].SO_NUMBER,PAYMENT_NO:"",AMOUNT:c.AVAILABLE_CREDIT,CREATED_BY:actor,CREATED_AT:ago(12-i),
      REMARKS:"DEMO OPENING CUSTOMER CREDIT",CUSTOMER_NAME:c.CLIENT_NAME,PAYMENT_ID:"",BALANCE_AFTER:c.AVAILABLE_CREDIT})));
    add("PRODUCTION_COMPLETION_BATCHES",progress.filter(p=>Number(p.COMPLETED_QTY)>0).slice(0,30).map((p,i)=>({
      BATCH_ID:id("PCB",i+1),SO_ITEM_ID:p.SO_ITEM_ID,SO_NUMBER:p.SO_NUMBER,ITEM_NUMBER:p.ITEM_NUMBER,ITEM_NAME:p.ITEM_NAME,
      COMPLETED_QTY:p.COMPLETED_QTY,COMPLETED_DATE:p.COMPLETED_DATE||ago(5),RDD_AT_COMPLETION:(sos.find(s=>s.SO_NUMBER===p.SO_NUMBER)||{}).REQUIRED_DELIVERY_DATE||"",
      CLASSIFICATION:i%3===0?"AHEAD":i%3===1?"ON_TIME":"DELAYED",BATCH_TYPE:"PARTIAL",RECORDED_AT:now,RECORDED_BY:actor})));
    add("INVOICE_SOURCE_REFERENCES",invoices.map((v,i)=>({SOURCE_REFERENCE_ID:id("INVSR",i+1),INVOICE_ID:v.INVOICE_ID,
      INVOICE_NO:v.INVOICE_NO,SOURCE_TYPE:"SALES_ORDER",SOURCE_ID:v.SO_ID,SOURCE_NUMBER:v.SO_NUMBER,CREATED_AT:now,CREATED_BY:actor})));
    add("INVOICE_DR_LINKS",invoices.filter(v=>v.DR_ID).map((v,i)=>({INVOICE_DR_LINK_ID:id("IDRL",i+1),INVOICE_ID:v.INVOICE_ID,
      INVOICE_NUMBER:v.INVOICE_NO,DR_ID:v.DR_ID,DR_NUMBER:v.DR_NUMBER,CREATED_AT:now})));
    add("INVOICE_PAYMENT_LINKS",payments.map((p,i)=>({INVOICE_PAYMENT_LINK_ID:id("IPYL",i+1),INVOICE_ID:p.INVOICE_ID,
      INVOICE_NUMBER:p.INVOICE_NO,PAYMENT_ID:p.PAYMENT_ID,PAYMENT_NUMBER:p.PAYMENT_NO,PAYMENT_TYPE:p.PAYMENT_TYPE||"PAYMENT",CREATED_AT:now})));
    const threadRows=sos.slice(0,8).map((s,i)=>({THREAD_ID:id("THREAD",i+1),SO_ID:s.SO_ID,SO_NUMBER:s.SO_NUMBER,
      SUBJECT:"DEMO - "+s.PROJECT+" coordination",CLIENT_NAME:s.CLIENT_NAME,PROJECT:s.PROJECT,STATUS:"OPEN",CREATED_AT:ago(7-i),
      CREATED_BY:userId,LAST_MESSAGE_ID:id("MSG",i+1),LAST_MESSAGE_AT:ago(1),LAST_MESSAGE_BY:userId,
      LAST_MESSAGE_PREVIEW:"Demo coordination update for "+s.SO_NUMBER,MESSAGE_COUNT:1,THREAD_TYPE:"SO"}));
    add("MESSAGES_THREADS",threadRows);
    add("MESSAGES",threadRows.map((t,i)=>({MESSAGE_ID:id("MSG",i+1),THREAD_ID:t.THREAD_ID,SENDER_USER_ID:userId,
      SENDER_USERNAME:username,SENDER_FULL_NAME:fullName,MESSAGE_TYPE:"TEXT",MESSAGE_BODY:"DEMO MESSAGE: Please review the status and coordination requirements for "+t.SO_NUMBER+".",
      ATTACHMENT_ID:"",ATTACHMENT_NAME:"",SENT_AT:ago(1),EDITED_AT:"",STATUS:"SENT"})));
    add("MESSAGES_PARTICIPANTS",threadRows.map(t=>({THREAD_ID:t.THREAD_ID,USER_ID:userId,ADDED_AT:now,ADDED_BY:userId,STATUS:"ACTIVE"})));
    add("MESSAGES_READ_STATUS",threadRows.map(t=>({THREAD_ID:t.THREAD_ID,USER_ID:userId,LAST_READ_MESSAGE_ID:t.LAST_MESSAGE_ID,LAST_READ_AT:now})));
    // Metadata-only attachment/document samples. No fake Drive IDs or working URLs are created.
    add("REQUEST_ATTACHMENTS",reqs.slice(0,8).map((r,i)=>({ATTACHMENT_ID:id("ATT",i+1),ATTACHMENT_NO:"ATT-DEMO-"+String(i+1).padStart(4,"0"),
      REQUEST_ID:r.REQUEST_ID,REQUEST_NO:r.REQUEST_NO,LIQUIDATION_ID:(liqs[i]||{}).LIQUIDATION_ID||"",
      LIQUIDATION_NO:(liqs[i]||{}).LIQUIDATION_NO||"",COMPANY:company,DOCUMENT_TYPE:i%2?"RECEIPT":"REQUEST_SUPPORT",
      FILE_NAME:"DEMO_SAMPLE_DOCUMENT_"+String(i+1)+".txt",DRIVE_FILE_ID:"",FILE_URL:"",MIME_TYPE:"text/plain",FILE_SIZE:0,
      UPLOADED_BY:userId,UPLOADER_NAME:fullName,UPLOADED_AT:now,STATUS:"DEMO_METADATA_ONLY"})));
    add("SYSTEM_FEEDBACK",Array.from({length:6},(_,i)=>({FEEDBACK_ID:id("FDBK",i+1),REFERENCE_NO:"FB-DEMO-"+String(i+1).padStart(4,"0"),
      COMPANY:company,SUBMITTED_BY_USER_ID:userId,SUBMITTED_BY_NAME:fullName,SUBMITTED_BY_USERNAME:username,SUBMITTED_BY_ROLE:admin.ROLE||"ADMIN",
      DEPARTMENT:["LOGISTICS","SALES","PRODUCTION","FINANCE"][i%4],FEEDBACK_TYPE:i%2?"SUGGESTION":"PROCESS",MODULE:["Sales Order","Delivery","Production","Payments"][i%4],
      SUBJECT:"DEMO feedback item "+(i+1),DESCRIPTION:"Sample feedback record for management demonstration. No real issue is being reported.",
      PRIORITY:i%3===0?"MEDIUM":"LOW",STATUS:i<2?"RESOLVED":"OPEN",ASSIGNED_TO:"",ADMIN_NOTES:"DEMO SAMPLE",ATTACHMENT_URL:"",
      CREATED_AT:ago(6-i),UPDATED_AT:now})));
    add("DOCUMENT_INDEX",Array.from({length:12},(_,i)=>({DOCUMENT_ID:id("DOC",i+1),DOCUMENT_TYPE:i%3===0?"SALES_ORDER":i%3===1?"DELIVERY_RECEIPT":"INVOICE",
      REFERENCE_ID:i%3===0?sos[i%sos.length].SO_ID:i%3===1?drs[i%drs.length].DR_ID:invoices[i%invoices.length].INVOICE_ID,
      REFERENCE_NUMBER:i%3===0?sos[i%sos.length].SO_NUMBER:i%3===1?drs[i%drs.length].DR_NUMBER:invoices[i%invoices.length].INVOICE_NO,
      FILE_NAME:"DEMO_DOCUMENT_"+String(i+1)+".txt",DRIVE_FILE_ID:"",DRIVE_FOLDER_ID:"",MIME_TYPE:"text/plain",FILE_URL:"",
      UPLOADED_BY:userId,UPLOADED_AT:now,STATUS:"DEMO_METADATA_ONLY"})));
    add("ACTIVITY_LOG",Array.from({length:30},(_,i)=>({LOG_ID:id("LOG",i+1),TIMESTAMP:ago(10-i%10),USER_ID:userId,USERNAME:username,
      ACTION:["CREATE","UPDATE","POST","VIEW"][i%4],MODULE:["Sales Order","Delivery","Production","Invoice","Payment","Request Center"][i%6],
      RECORD_ID:(i%6===0?sos[i%sos.length].SO_ID:i%6===1?deliveries[i%deliveries.length].DELIVERY_ID:
        i%6===2?(progress[i%progress.length].SO_ITEM_ID||""):i%6===3?invoices[i%invoices.length].INVOICE_ID:
        i%6===4?payments[i%payments.length].PAYMENT_ID:(reqs[i%reqs.length]||{}).REQUEST_ID||""),
      RECORD_NUMBER:(i%6===0?sos[i%sos.length].SO_NUMBER:i%6===1?deliveries[i%deliveries.length].DELIVERY_NUMBER:
        i%6===3?invoices[i%invoices.length].INVOICE_NO:i%6===4?payments[i%payments.length].PAYMENT_NO:(reqs[i%reqs.length]||{}).REQUEST_NO||""),
      DETAILS:"DEMO SAMPLE ACTIVITY - generated for system presentation",STATUS:"SUCCESS"})));
    add("SETTINGS",[
      {SETTING_ID:id("SET",1),CATEGORY:"DEMO",SETTING_KEY:"DEMO_DATASET_VERSION",SETTING_VALUE:"2",DESCRIPTION:"DEMO sample dataset version",STATUS:"ACTIVE",UPDATED_AT:now},
      {SETTING_ID:id("SET",2),CATEGORY:"DEMO",SETTING_KEY:"DEMO_DATASET_LABEL",SETTING_VALUE:"MANAGEMENT PRESENTATION DATA",DESCRIPTION:"Identifies generated DEMO records",STATUS:"ACTIVE",UPDATED_AT:now},
      {SETTING_ID:id("SET",3),CATEGORY:"DEMO",SETTING_KEY:"DEMO_DATA_WARNING",SETTING_VALUE:"DEMO ONLY - NOT FOR LIVE OPERATIONS",DESCRIPTION:"Warning label for demo environment",STATUS:"ACTIVE",UPDATED_AT:now}
    ]);
    const counts = addedCounts;
    const totalAdded = Object.values(counts).reduce((a,b)=>a+b,0);
    props.setProperty(marker,stamp);
    const result = {batch:stamp,addedCounts:counts,skippedSheets:skippedSheets,totalAdded:totalAdded};
    Logger.log(JSON.stringify(result));
    return result;
  } finally { lock.releaseLock(); }
}
