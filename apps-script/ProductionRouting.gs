/* =========================================================
   LOGIS-TECH — SECTION-BASED PRODUCTION ROUTING
   Each JO item has its own required sections. Unassigned work
   is invisible to TLs. Only assigned TLs can update their section.
========================================================= */
const PRODUCTION_SECTIONS_ = [
  "ENGINEERING / PROGRAM",
  "MACHINERIES",
  "FABRICATION",
  "BUSBARRING",
  "POWDER COATING",
  "FINAL ASSEMBLY",
  "WIRING",
  "QUALITY CONTROL",
  "LOGISTICS"
];
const PRODUCTION_ROUTE_HEADERS_ = [
  "ROUTE_ID","SO_ITEM_ID","SO_NUMBER","JO_NUMBER","ITEM_NUMBER","ITEM_NAME",
  "SECTION","REQUIRED","ASSIGNED_USERNAME","STATUS","STARTED_DATE",
  "COMPLETED_DATE","REMARKS","UPDATED_AT","UPDATED_BY","CREATED_AT","CREATED_BY",
  "USES_WAREHOUSE_STOCK_BOX"
];
const PRODUCTION_TL_HEADERS_ = [
  "USER_ID","USERNAME","FULL_NAME","SECTION","ACTIVE","CREATED_AT","CREATED_BY","UPDATED_AT","UPDATED_BY"
];

function productionRoutingSheet_() {
  const ss = getSheet(CONFIG.SHEETS.SALES_ORDERS).getParent();
  let sh = ss.getSheetByName("PRODUCTION_SECTION_ROUTING");
  if (!sh) {
    sh = ss.insertSheet("PRODUCTION_SECTION_ROUTING");
    sh.getRange(1,1,1,PRODUCTION_ROUTE_HEADERS_.length).setValues([PRODUCTION_ROUTE_HEADERS_]);
    sh.setFrozenRows(1);
  } else productionEnsureHeaders_(sh, PRODUCTION_ROUTE_HEADERS_);
  return sh;
}
function productionTLMapSheet_() {
  const ss = getSheet(CONFIG.SHEETS.SALES_ORDERS).getParent();
  let sh = ss.getSheetByName("PRODUCTION_TL_ASSIGNMENTS");
  if (!sh) {
    sh = ss.insertSheet("PRODUCTION_TL_ASSIGNMENTS");
    sh.getRange(1,1,1,PRODUCTION_TL_HEADERS_.length).setValues([PRODUCTION_TL_HEADERS_]);
    sh.setFrozenRows(1);
  } else productionEnsureHeaders_(sh, PRODUCTION_TL_HEADERS_);
  return sh;
}
function productionEnsureHeaders_(sh, required) {
  const last = Math.max(1, sh.getLastColumn());
  const headers = sh.getRange(1,1,1,last).getValues()[0].map(v=>String(v||"").trim().toUpperCase());
  const missing = required.filter(h=>headers.indexOf(h)<0);
  if (missing.length) sh.getRange(1,last+1,1,missing.length).setValues([missing]);
}
function productionHeaderMap_(sh) {
  const h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(v=>String(v||"").trim().toUpperCase());
  const m={};h.forEach((v,i)=>{if(v)m[v]=i;});return m;
}
function productionNormSection_(value) {
  const s=String(value||"").trim().toUpperCase();
  return PRODUCTION_SECTIONS_.indexOf(s)>=0?s:"";
}
function productionDate_(value) {
  if(!value)return "";
  if(value instanceof Date&&!isNaN(value.getTime()))return Utilities.formatDate(value,Session.getScriptTimeZone(),"yyyy-MM-dd");
  const s=String(value).trim(),m=s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m?m[1]:"";
}
function productionRequireAdmin_(payload) {
  return requireProductionOrdersUser_(payload,["ADMIN"]);
}
function productionGetItemContext_(soItemId) {
  const sh=getSheet(CONFIG.SHEETS.SALES_ORDER_ITEMS),v=sh.getDataRange().getValues();
  if(v.length<2)throw new Error("No Sales Order items were found.");
  const h=v[0].map(x=>String(x||"").trim().toUpperCase());
  const ix=n=>h.indexOf(n);
  const idCol=ix("SO_ITEM_ID")>=0?ix("SO_ITEM_ID"):ix("ITEM_ID");
  const soCol=ix("SO_NUMBER"),noCol=ix("ITEM_NUMBER"),nameCol=ix("ITEM_NAME"),qtyCol=ix("QTY");
  for(let r=1;r<v.length;r++)if(String(v[r][idCol]||"").trim()===String(soItemId).trim()){
    return {soNumber:String(v[r][soCol]||"").trim(),itemNumber:noCol>=0?String(v[r][noCol]||""):"",itemName:nameCol>=0?String(v[r][nameCol]||""):"",orderedQty:qtyCol>=0?Number(v[r][qtyCol]||0):0};
  }
  throw new Error("Sales Order item not found.");
}
function productionGetTLAssignment_(username) {
  const sh=productionTLMapSheet_(),v=sh.getDataRange().getValues(),h=productionHeaderMap_(sh);
  const key=String(username||"").trim().toLowerCase();
  for(let r=1;r<v.length;r++){
    if(String(v[r][h.USERNAME]||"").trim().toLowerCase()===key &&
       String(v[r][h.ACTIVE]||"TRUE").trim().toUpperCase()!=="FALSE"){
      return {row:r+1,userId:String(v[r][h.USER_ID]||""),username:String(v[r][h.USERNAME]||""),fullName:String(v[r][h.FULL_NAME]||""),section:productionNormSection_(v[r][h.SECTION])};
    }
  }
  return null;
}

/* Admin assigns a Production account to one section. Account must already exist. */
function productionSaveTLSection(payload) {
  try {
    const admin=productionRequireAdmin_(payload);
    const username=String(payload.username||"").trim();
    const section=productionNormSection_(payload.section);
    if(!username||!section)throw new Error("Select a valid Production account and section.");
    const users=getSpreadsheetHandle_(getUsersSpreadsheetId_()).getSheetByName("USERS");
    if(!users)throw new Error("Central USERS sheet was not found.");
    const uv=users.getDataRange().getValues(),uh=uv[0].map(v=>String(v||"").trim().toUpperCase());
    const ui= n=>uh.indexOf(n),userRow=uv.slice(1).find(r=>String(r[ui("USERNAME")]||"").trim().toLowerCase()===username.toLowerCase());
    if(!userRow)throw new Error("Username was not found in USERS.");
    if(!["PRODUCTION TL","PRODUCTION"].includes(String(userRow[ui("ROLE")]||"").trim().toUpperCase()))throw new Error("The selected account must have the PRODUCTION TL role.");
    if(String(userRow[ui("STATUS")]||"ACTIVE").trim().toUpperCase()!=="ACTIVE")throw new Error("The selected account is not active.");
    const userId=String(userRow[ui("USER_ID")]||""),fullName=String(userRow[ui("FULL_NAME")]||"");
    const sh=productionTLMapSheet_(),v=sh.getDataRange().getValues(),h=productionHeaderMap_(sh);
    let rowNo=-1;
    for(let r=1;r<v.length;r++)if(String(v[r][h.USERNAME]||"").trim().toLowerCase()===username.toLowerCase()){rowNo=r+1;break;}
    const now=new Date(),data={USER_ID:userId,USERNAME:username,FULL_NAME:fullName,SECTION:section,ACTIVE:true,UPDATED_AT:now,UPDATED_BY:admin.username};
    if(rowNo<0){data.CREATED_AT=now;data.CREATED_BY=admin.username;rowNo=sh.getLastRow()+1;}
    Object.keys(data).forEach(k=>sh.getRange(rowNo,h[k]+1).setValue(data[k]));
    return {success:true,message:"Production TL assigned to "+section+".",assignment:{username:username,fullName:fullName,section:section}};
  }catch(e){return {success:false,message:e.message||String(e)};}
}

/* Admin saves the routing for one JO item. Sections omitted from requiredSections are not required. */
function productionSaveItemRouting(payload) {
  const lock=LockService.getScriptLock();
  try{
    lock.waitLock(30000);
    const admin=productionRequireAdmin_(payload);
    const id=String(payload.soItemId||"").trim();
    if(!id)throw new Error("Missing JO item reference.");
    const item=productionGetItemContext_(id);
    const sections=Array.isArray(payload.requiredSections)?payload.requiredSections.map(productionNormSection_).filter(Boolean):[];
    if(new Set(sections).size!==sections.length)throw new Error("A production section was selected more than once.");
    const usesStockBox=payload.usesWarehouseStockBox===true;
    const sh=productionRoutingSheet_(),v=sh.getDataRange().getValues(),h=productionHeaderMap_(sh);
    const existing={};
    for(let r=1;r<v.length;r++)if(String(v[r][h.SO_ITEM_ID]||"").trim()===id)existing[String(v[r][h.SECTION]||"").trim().toUpperCase()]={row:r+1,values:v[r]};
    const now=new Date(),created=[];
    PRODUCTION_SECTIONS_.forEach(section=>{
      const required=sections.indexOf(section)>=0,old=existing[section];
      if(old){
        sh.getRange(old.row,h.REQUIRED+1).setValue(required);
        sh.getRange(old.row,h.USES_WAREHOUSE_STOCK_BOX+1).setValue(usesStockBox);
        sh.getRange(old.row,h.UPDATED_AT+1).setValue(now);
        sh.getRange(old.row,h.UPDATED_BY+1).setValue(admin.username);
        if(!required)sh.getRange(old.row,h.ASSIGNED_USERNAME+1).setValue("");
      }else{
        const obj={ROUTE_ID:Utilities.getUuid(),SO_ITEM_ID:id,SO_NUMBER:item.soNumber,JO_NUMBER:String(payload.jobOrder||""),ITEM_NUMBER:item.itemNumber,ITEM_NAME:item.itemName,SECTION:section,REQUIRED:required,ASSIGNED_USERNAME:"",STATUS:"NOT STARTED",STARTED_DATE:"",COMPLETED_DATE:"",REMARKS:"",UPDATED_AT:now,UPDATED_BY:admin.username,CREATED_AT:now,CREATED_BY:admin.username,USES_WAREHOUSE_STOCK_BOX:usesStockBox};
        created.push(PRODUCTION_ROUTE_HEADERS_.map(k=>obj[k]===undefined?"":obj[k]));
      }
    });
    if(created.length)sh.getRange(sh.getLastRow()+1,1,created.length,PRODUCTION_ROUTE_HEADERS_.length).setValues(created);
    // Assign only sections with an explicit TL username; unassigned sections stay invisible to TLs.
    const assignments=payload.assignments&&typeof payload.assignments==="object"?payload.assignments:{};
    Object.keys(assignments).forEach(sectionKey=>{
      const section=productionNormSection_(sectionKey),username=String(assignments[sectionKey]||"").trim();
      if(!section||sections.indexOf(section)<0)return;
      const tl=productionGetTLAssignment_(username);
      if(!tl||tl.section!==section)throw new Error("The selected TL is not assigned to "+section+".");
      const rows=sh.getDataRange().getValues();
      for(let r=1;r<rows.length;r++)if(String(rows[r][h.SO_ITEM_ID]||"").trim()===id&&String(rows[r][h.SECTION]||"").trim().toUpperCase()===section){
        sh.getRange(r+1,h.ASSIGNED_USERNAME+1).setValue(username);
        sh.getRange(r+1,h.UPDATED_AT+1).setValue(now);
        sh.getRange(r+1,h.UPDATED_BY+1).setValue(admin.username);
      }
    });
    return {success:true,message:"Production routing saved. Only assigned sections will appear in TL monitoring.",soItemId:id,requiredSections:sections,usesWarehouseStockBox:usesStockBox};
  }catch(e){return {success:false,message:e.message||String(e)};}
  finally{try{lock.releaseLock();}catch(ignore){}}
}

/* Admin view: posted JO items plus current section routing. */
function getProductionRoutingAdminData(payload) {
  try{
    productionRequireAdmin_(payload);
    const so=getSheet(CONFIG.SHEETS.SALES_ORDERS).getDataRange().getValues();
    const it=getSheet(CONFIG.SHEETS.SALES_ORDER_ITEMS).getDataRange().getValues();
    if(so.length<2||it.length<2)return {success:true,items:[],tlAssignments:[],sections:PRODUCTION_SECTIONS_};
    const sh=so[0].map(v=>String(v||"").trim().toUpperCase()),ih=it[0].map(v=>String(v||"").trim().toUpperCase());
    const si=n=>sh.indexOf(n),ii=n=>ih.indexOf(n),posted={};
    const soCol=si("SO_NUMBER"),postCol=si("POSTED_TO_PRODUCTION"),joCol=si("JOB_ORDER")>=0?si("JOB_ORDER"):si("JO"),clientCol=si("CLIENT_NAME")>=0?si("CLIENT_NAME"):si("CLIENT");
    for(let r=1;r<so.length;r++){const row=so[r],number=String(row[soCol]||"").trim();if(number&&plantIsPostedToProduction_(postCol>=0?row[postCol]:true))posted[number]={soNumber:number,jobOrder:joCol>=0?String(row[joCol]||""):"",clientName:clientCol>=0?String(row[clientCol]||""):""};}
    const routes=productionRoutingSheet_(),rv=routes.getDataRange().getValues(),rh=productionHeaderMap_(routes),byItem={};
    for(let r=1;r<rv.length;r++){const id=String(rv[r][rh.SO_ITEM_ID]||"").trim();if(!id)continue;(byItem[id]||(byItem[id]=[])).push({section:String(rv[r][rh.SECTION]||""),required:String(rv[r][rh.REQUIRED]).toUpperCase()==="TRUE",assignedUsername:String(rv[r][rh.ASSIGNED_USERNAME]||""),status:String(rv[r][rh.STATUS]||"NOT STARTED"),completedDate:productionDate_(rv[r][rh.COMPLETED_DATE]),remarks:String(rv[r][rh.REMARKS]||""),usesWarehouseStockBox:String(rv[r][rh.USES_WAREHOUSE_STOCK_BOX]).toUpperCase()==="TRUE"});}
    const items=[];
    for(let r=1;r<it.length;r++){const row=it[r],soNo=String(row[ii("SO_NUMBER")]||"").trim(),order=posted[soNo];if(!order)continue;const idCol=ii("SO_ITEM_ID")>=0?ii("SO_ITEM_ID"):ii("ITEM_ID"),id=String(row[idCol]||"").trim();if(!id)continue;items.push({soItemId:id,soNumber:soNo,jobOrder:order.jobOrder,clientName:order.clientName,itemNumber:ii("ITEM_NUMBER")>=0?String(row[ii("ITEM_NUMBER")]||""):"",itemName:ii("ITEM_NAME")>=0?String(row[ii("ITEM_NAME")]||""):"",orderedQty:ii("QTY")>=0?Number(row[ii("QTY")]||0):0,routes:byItem[id]||[]});}
    const tlSh=productionTLMapSheet_(),tv=tlSh.getDataRange().getValues(),th=productionHeaderMap_(tlSh),tls=[];
    for(let r=1;r<tv.length;r++)if(String(tv[r][th.ACTIVE]||"TRUE").toUpperCase()!=="FALSE")tls.push({username:String(tv[r][th.USERNAME]||""),fullName:String(tv[r][th.FULL_NAME]||""),section:String(tv[r][th.SECTION]||"")});
    return {success:true,items:items,tlAssignments:tls,sections:PRODUCTION_SECTIONS_};
  }catch(e){return {success:false,message:e.message||String(e),items:[]};}
}

/* TL view: only rows explicitly assigned to the logged-in username and mapped section. */
function getProductionTLPortalData(payload) {
  try{
    const user=requireProductionOrdersUser_(payload,["PRODUCTION TL","PRODUCTION"]);
    const tl=productionGetTLAssignment_(user.username);
    if(!tl||!tl.section)throw new Error("Your Production account has no assigned section. Please contact the Admin.");
    const sh=productionRoutingSheet_(),v=sh.getDataRange().getValues(),h=productionHeaderMap_(sh),items=[];
    for(let r=1;r<v.length;r++){
      const row=v[r];
      if(String(row[h.REQUIRED]).toUpperCase()!=="TRUE"||String(row[h.ASSIGNED_USERNAME]||"").trim().toLowerCase()!==user.username.toLowerCase()||String(row[h.SECTION]||"").trim().toUpperCase()!==tl.section)continue;
      items.push({routeId:String(row[h.ROUTE_ID]||""),soItemId:String(row[h.SO_ITEM_ID]||""),soNumber:String(row[h.SO_NUMBER]||""),jobOrder:String(row[h.JO_NUMBER]||""),itemNumber:String(row[h.ITEM_NUMBER]||""),itemName:String(row[h.ITEM_NAME]||""),section:tl.section,status:String(row[h.STATUS]||"NOT STARTED"),startedDate:productionDate_(row[h.STARTED_DATE]),completedDate:productionDate_(row[h.COMPLETED_DATE]),remarks:String(row[h.REMARKS]||""),usesWarehouseStockBox:String(row[h.USES_WAREHOUSE_STOCK_BOX]).toUpperCase()==="TRUE"});
    }
    items.sort((a,b)=>String(a.jobOrder).localeCompare(String(b.jobOrder))||String(a.itemName).localeCompare(String(b.itemName)));
    return {success:true,section:tl.section,fullName:tl.fullName||user.username,items:items,count:items.length};
  }catch(e){return {success:false,message:e.message||String(e),items:[]};}
}

/* TL can update only the section row assigned to their own account. */
function productionUpdateTLItem(payload) {
  const lock=LockService.getScriptLock();
  try{
    lock.waitLock(30000);
    const user=requireProductionOrdersUser_(payload,["PRODUCTION TL","PRODUCTION"]);
    const tl=productionGetTLAssignment_(user.username);
    if(!tl||!tl.section)throw new Error("Your Production account has no assigned section.");
    const routeId=String(payload.routeId||"").trim();
    const status=String(payload.status||"").trim().toUpperCase();
    if(!routeId||["NOT STARTED","ONGOING","ON HOLD","COMPLETED"].indexOf(status)<0)throw new Error("Select a valid production status.");
    const sh=productionRoutingSheet_(),v=sh.getDataRange().getValues(),h=productionHeaderMap_(sh);
    let rowNo=-1;
    for(let r=1;r<v.length;r++)if(String(v[r][h.ROUTE_ID]||"").trim()===routeId){rowNo=r+1;const row=v[r];if(String(row[h.REQUIRED]).toUpperCase()!=="TRUE"||String(row[h.ASSIGNED_USERNAME]||"").trim().toLowerCase()!==user.username.toLowerCase()||String(row[h.SECTION]||"").trim().toUpperCase()!==tl.section)throw new Error("Access denied. This item is not assigned to your section account.");break;}
    if(rowNo<0)throw new Error("Assigned production task was not found.");
    const date=String(payload.completedDate||"").trim(),remarks=String(payload.remarks||"").trim();
    if(status==="COMPLETED"&&!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Select the completed date before saving.");
    if(remarks.length>1000)throw new Error("Remarks must be 1,000 characters or fewer.");
    const now=new Date();
    sh.getRange(rowNo,h.STATUS+1).setValue(status);
    sh.getRange(rowNo,h.STARTED_DATE+1).setValue(status==="NOT STARTED"?"":(productionDate_(payload.startedDate)||productionDate_(v[rowNo-1][h.STARTED_DATE])||Utilities.formatDate(now,Session.getScriptTimeZone(),"yyyy-MM-dd")));
    sh.getRange(rowNo,h.COMPLETED_DATE+1).setValue(status==="COMPLETED"?date:"");
    sh.getRange(rowNo,h.REMARKS+1).setValue(remarks);
    sh.getRange(rowNo,h.UPDATED_AT+1).setValue(now);
    sh.getRange(rowNo,h.UPDATED_BY+1).setValue(user.username);
    return {success:true,message:"Production section update saved."};
  }catch(e){return {success:false,message:e.message||String(e)};}
  finally{try{lock.releaseLock();}catch(ignore){}}
}
