/* =========================================================
   LOGIS-TECH — PRODUCTION SECTION HISTORY
   Append-only completion and transfer audit trail.
========================================================= */
const PRODUCTION_COMPLETION_HISTORY_HEADERS_ = [
  "COMPLETION_ID","ROUTE_ID","SO_ITEM_ID","JO_NUMBER","SO_NUMBER","ITEM_NAME",
  "SECTION","QTY_DONE","COMPLETION_DATE","REMARKS","RECORDED_BY","CREATED_AT"
];
const PRODUCTION_TRANSFER_HISTORY_HEADERS_ = [
  "TRANSFER_ID","ROUTE_ID","SO_ITEM_ID","JO_NUMBER","SO_NUMBER","ITEM_NAME",
  "FROM_SECTION","TO_SECTION","QTY_TRANSFERRED","TRANSFER_DATE","REMARKS",
  "RECORDED_BY","RECEIVED_BY","RECEIVED_DATE","CREATED_AT"
];
const PRODUCTION_MONITOR_READ_ROLES_ = ["ADMIN","PRODUCTION STAFF","SALES","LOGISTICS","FINANCE","PAYMENT","ACCOUNTING","PRODUCTION TL","PRODUCTION","TL WIRING","TL BUSBARRING","TL QC","TL FINAL ASSEMBLY","TL POWDER COATING","TL FABRICATION","TL MACHINES"];

function productionHistorySheet_(name, headers) {
  const ss = getSheet(CONFIG.SHEETS.SALES_ORDERS).getParent();
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error("Required sheet " + name + " was not found. Please create it using the provided headers.");
  const actual = sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getValues()[0].map(v=>String(v||"").trim().toUpperCase());
  const missing = headers.filter(h=>actual.indexOf(h)<0);
  if (missing.length) throw new Error(name + " is missing headers: " + missing.join(", "));
  return sh;
}
function productionHistoryMap_(sh) {
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(v=>String(v||"").trim().toUpperCase());
  const map={};headers.forEach((v,i)=>{if(v)map[v]=i;});return map;
}
function productionHistoryRoute_(routeId) {
  const sh=productionRoutingSheet_(),v=sh.getDataRange().getValues(),h=productionHeaderMap_(sh);
  for(let r=1;r<v.length;r++) if(String(v[r][h.ROUTE_ID]||"").trim()===String(routeId||"").trim()) {
    const x=v[r];
    return {sheet:sh,row:r+1,routeId:String(x[h.ROUTE_ID]||""),soItemId:String(x[h.SO_ITEM_ID]||""),soNumber:String(x[h.SO_NUMBER]||""),jobOrder:String(x[h.JO_NUMBER]||""),itemName:String(x[h.ITEM_NAME]||""),section:productionNormSection_(x[h.SECTION]),required:String(x[h.REQUIRED]).toUpperCase()==="TRUE",assignedUsername:String(x[h.ASSIGNED_USERNAME]||"").trim(),status:String(x[h.STATUS]||"NOT STARTED"),remarks:String(x[h.REMARKS]||"")};
  }
  throw new Error("Production route was not found.");
}
function productionHistoryRequireRouteAccess_(user, route, allowNotRequired) {
  if (!route.required && !allowNotRequired) throw new Error("This section is marked Not Required.");
  if (user.role==="ADMIN" || user.role==="PRODUCTION STAFF") return;
  if (!productionIsTLRole_(user.role)) throw new Error("Your account is view-only for production monitoring.");
  const tl=productionGetTLAssignment_(user.username);
  if (!tl || tl.section!==route.section) {
    throw new Error("Access denied. This item is not assigned to your Production section account.");
  }
}
function productionHistoryGetItemQty_(soItemId) {
  const sh=getSheet(CONFIG.SHEETS.SALES_ORDER_ITEMS),v=sh.getDataRange().getValues();
  if(v.length<2)throw new Error("Sales Order item was not found.");
  const h=v[0].map(x=>String(x||"").trim().toUpperCase()),id=h.indexOf("SO_ITEM_ID")>=0?h.indexOf("SO_ITEM_ID"):h.indexOf("ITEM_ID"),q=h.indexOf("QTY");
  for(let r=1;r<v.length;r++)if(String(v[r][id]||"").trim()===String(soItemId).trim())return Number(v[r][q]||0);
  throw new Error("Sales Order item was not found.");
}
function getProductionDepartmentMonitoringData(payload) {
  try {
    productionEnsureAutomaticRoutes_();
    const user=authorizeRole_(payload,PRODUCTION_MONITOR_READ_ROLES_);
    const so=getSheet(CONFIG.SHEETS.SALES_ORDERS).getDataRange().getValues();
    const items=getSheet(CONFIG.SHEETS.SALES_ORDER_ITEMS).getDataRange().getValues();
    if(so.length<2||items.length<2)return {success:true,items:[],sections:PRODUCTION_SECTIONS_};
    const sh=so[0].map(x=>String(x||"").trim().toUpperCase()),ih=items[0].map(x=>String(x||"").trim().toUpperCase());
    const si=n=>sh.indexOf(n),ii=n=>ih.indexOf(n),soIdx=si("SO_NUMBER"),postIdx=si("POSTED_TO_PRODUCTION"),joIdx=si("JOB_ORDER")>=0?si("JOB_ORDER"):si("JO"),clientIdx=si("CLIENT_NAME")>=0?si("CLIENT_NAME"):si("CLIENT");
    const posted={};
    for(let r=1;r<so.length;r++){const n=String(so[r][soIdx]||"").trim();if(n&&(postIdx<0||plantIsPostedToProduction_(so[r][postIdx])))posted[n]={jo:joIdx>=0?String(so[r][joIdx]||""):"",client:clientIdx>=0?String(so[r][clientIdx]||""):""};}
    const routeSh=productionRoutingSheet_(),rv=routeSh.getDataRange().getValues(),rh=productionHeaderMap_(routeSh),routes={};
    for(let r=1;r<rv.length;r++){const id=String(rv[r][rh.SO_ITEM_ID]||"").trim();if(!id)continue;(routes[id]||(routes[id]=[])).push({routeId:String(rv[r][rh.ROUTE_ID]||""),section:String(rv[r][rh.SECTION]||""),required:String(rv[r][rh.REQUIRED]).toUpperCase()==="TRUE",assignedUsername:String(rv[r][rh.ASSIGNED_USERNAME]||""),status:String(rv[r][rh.STATUS]||"NOT STARTED"),remarks:String(rv[r][rh.REMARKS]||"")});}
    const comp=productionHistorySheet_("PRODUCTION_COMPLETION_HISTORY",PRODUCTION_COMPLETION_HISTORY_HEADERS_),cv=comp.getDataRange().getValues(),ch=productionHistoryMap_(comp),qtyByRoute={},latestByRoute={};
    for(let r=1;r<cv.length;r++){const id=String(cv[r][ch.ROUTE_ID]||"");if(!id)continue;qtyByRoute[id]=(qtyByRoute[id]||0)+Number(cv[r][ch.QTY_DONE]||0);latestByRoute[id]={date:productionDate_(cv[r][ch.COMPLETION_DATE]),remarks:String(cv[r][ch.REMARKS]||""),by:String(cv[r][ch.RECORDED_BY]||"")};}
    const out=[];
    for(let r=1;r<items.length;r++){const x=items[r],soNo=String(x[ii("SO_NUMBER")]||"").trim(),order=posted[soNo];if(!order)continue;const idCol=ii("SO_ITEM_ID")>=0?ii("SO_ITEM_ID"):ii("ITEM_ID"),id=String(x[idCol]||"").trim();if(!id)continue;
      let itemRoutes=routes[id]||[];
      if(productionIsTLRole_(user.role)){const tl=productionGetTLAssignment_(user.username);if(!tl){continue;}itemRoutes=itemRoutes.filter(rt=>rt.section===tl.section);if(!itemRoutes.length)continue;}
      itemRoutes=itemRoutes.map(rt=>Object.assign({},rt,{qtyDone:Number(qtyByRoute[rt.routeId]||0),latest:latestByRoute[rt.routeId]||null}));
      out.push({soItemId:id,soNumber:soNo,jobOrder:order.jo,clientName:order.client,itemNumber:ii("ITEM_NUMBER")>=0?String(x[ii("ITEM_NUMBER")]||""):"",itemName:ii("ITEM_NAME")>=0?String(x[ii("ITEM_NAME")]||""):"",orderedQty:ii("QTY")>=0?Number(x[ii("QTY")]||0):0,qtyDone:0,routes:itemRoutes});
    }
    const transfers=productionHistorySheet_("PRODUCTION_TRANSFER_HISTORY",PRODUCTION_TRANSFER_HISTORY_HEADERS_),tv=transfers.getDataRange().getValues(),th=productionHistoryMap_(transfers),transferRows=[];
    for(let r=1;r<tv.length;r++){const z=tv[r];transferRows.push({transferId:String(z[th.TRANSFER_ID]||""),routeId:String(z[th.ROUTE_ID]||""),soItemId:String(z[th.SO_ITEM_ID]||""),fromSection:String(z[th.FROM_SECTION]||""),toSection:String(z[th.TO_SECTION]||""),qty:Number(z[th.QTY_TRANSFERRED]||0),date:productionDate_(z[th.TRANSFER_DATE]),remarks:String(z[th.REMARKS]||""),recordedBy:String(z[th.RECORDED_BY]||""),receivedBy:String(z[th.RECEIVED_BY]||""),receivedDate:productionDate_(z[th.RECEIVED_DATE])});}
    out.forEach(item=>{const required=item.routes.filter(rt=>rt.required);item.qtyDone=required.length?Math.min(item.orderedQty,...required.map(rt=>rt.qtyDone)):0;});
    if(productionIsTLRole_(user.role)){const visibleRouteIds={};out.forEach(item=>item.routes.forEach(route=>{visibleRouteIds[route.routeId]=true;}));for(let i=transferRows.length-1;i>=0;i--)if(!visibleRouteIds[transferRows[i].routeId])transferRows.splice(i,1);}
    return {success:true,items:out,sections:PRODUCTION_SECTIONS_,transfers:transferRows,authorizedUser:user.username,role:user.role};
  } catch(e) {return {success:false,message:e.message||String(e),items:[],transfers:[]};}
}
function saveProductionCompletionEntry(payload) {
  const lock=LockService.getScriptLock();
  try {
    lock.waitLock(30000);payload=payload||{};
    const user=authorizeRole_(payload,["ADMIN","PRODUCTION STAFF"].concat(PRODUCTION_TL_ROLE_NAMES_)),route=productionHistoryRoute_(payload.routeId);
    productionHistoryRequireRouteAccess_(user,route);
    const qty=Number(payload.qtyDone),date=String(payload.completionDate||"").trim(),remarks=String(payload.remarks||"").trim();
    if(!isFinite(qty)||qty<=0)throw new Error("Enter a completion quantity greater than zero.");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Select a valid completion date.");
    if(remarks.length>1000)throw new Error("Remarks must be 1,000 characters or fewer.");
    const total=productionHistoryRouteQty_(route.routeId)+qty,ordered=productionHistoryGetItemQty_(route.soItemId);
    if(total>ordered)throw new Error("Section completion quantity cannot exceed ordered quantity ("+ordered+").");
    const sh=productionHistorySheet_("PRODUCTION_COMPLETION_HISTORY",PRODUCTION_COMPLETION_HISTORY_HEADERS_);
    const data={COMPLETION_ID:Utilities.getUuid(),ROUTE_ID:route.routeId,SO_ITEM_ID:route.soItemId,JO_NUMBER:route.jobOrder,SO_NUMBER:route.soNumber,ITEM_NAME:route.itemName,SECTION:route.section,QTY_DONE:qty,COMPLETION_DATE:date,REMARKS:remarks,RECORDED_BY:user.username,CREATED_AT:new Date()};
    sh.appendRow(PRODUCTION_COMPLETION_HISTORY_HEADERS_.map(k=>data[k]===undefined?"":data[k]));
    const status=total>=ordered?"COMPLETED":"ONGOING",h=productionHeaderMap_(route.sheet);
    route.sheet.getRange(route.row,h.STATUS+1).setValue(status);route.sheet.getRange(route.row,h.COMPLETED_DATE+1).setValue(status==="COMPLETED"?date:"");route.sheet.getRange(route.row,h.REMARKS+1).setValue(remarks);route.sheet.getRange(route.row,h.UPDATED_AT+1).setValue(new Date());route.sheet.getRange(route.row,h.UPDATED_BY+1).setValue(user.username);
    return {success:true,message:"Completion entry saved.",completionId:data.COMPLETION_ID};
  } catch(e) {return {success:false,message:e.message||String(e)};} finally {try{lock.releaseLock();}catch(ignore){}}
}
function productionHistoryRouteQty_(routeId) {
  const sh=productionHistorySheet_("PRODUCTION_COMPLETION_HISTORY",PRODUCTION_COMPLETION_HISTORY_HEADERS_),v=sh.getDataRange().getValues(),h=productionHistoryMap_(sh);let total=0;
  for(let r=1;r<v.length;r++)if(String(v[r][h.ROUTE_ID]||"")===String(routeId))total+=Number(v[r][h.QTY_DONE]||0);
  return total;
}
function saveProductionTransferEntry(payload) {
  const lock=LockService.getScriptLock();
  try {
    lock.waitLock(30000);payload=payload||{};
    const user=authorizeRole_(payload,["ADMIN"].concat(PRODUCTION_TL_ROLE_NAMES_)),route=productionHistoryRoute_(payload.routeId);
    productionHistoryRequireRouteAccess_(user,route);
    const to=productionNormSection_(payload.toSection),qty=Number(payload.qtyTransferred),date=String(payload.transferDate||"").trim(),remarks=String(payload.remarks||"").trim();
    if(!to||to===route.section)throw new Error("Select a different valid receiving section.");
    if(!isFinite(qty)||qty<=0)throw new Error("Enter a transfer quantity greater than zero.");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Select a valid transfer date.");
    const routeSh=productionRoutingSheet_(),routeValues=routeSh.getDataRange().getValues(),routeHeaders=productionHeaderMap_(routeSh);let targetRoute=null;
    for(let r=1;r<routeValues.length;r++)if(String(routeValues[r][routeHeaders.SO_ITEM_ID]||"").trim()===route.soItemId&&String(routeValues[r][routeHeaders.SECTION]||"").trim().toUpperCase()===to&&String(routeValues[r][routeHeaders.REQUIRED]).toUpperCase()==="TRUE"){targetRoute={row:r+1,username:String(routeValues[r][routeHeaders.ASSIGNED_USERNAME]||"")};break;}
    if(!targetRoute)throw new Error("The receiving section is not included in this item’s required production routing.");
    const alreadyTransferred=productionHistoryTransferredQty_(route.routeId);
    if(alreadyTransferred+qty>productionHistoryRouteQty_(route.routeId))throw new Error("Transferred quantity cannot exceed the completed quantity recorded for this section.");
    const toTl=productionGetTLAssignment_(String(payload.receivedByUsername||"").trim());
    if(payload.receivedByUsername&&(!toTl||toTl.section!==to))throw new Error("The receiving TL is not assigned to "+to+".");
    const sh=productionHistorySheet_("PRODUCTION_TRANSFER_HISTORY",PRODUCTION_TRANSFER_HISTORY_HEADERS_),data={TRANSFER_ID:Utilities.getUuid(),ROUTE_ID:route.routeId,SO_ITEM_ID:route.soItemId,JO_NUMBER:route.jobOrder,SO_NUMBER:route.soNumber,ITEM_NAME:route.itemName,FROM_SECTION:route.section,TO_SECTION:to,QTY_TRANSFERRED:qty,TRANSFER_DATE:date,REMARKS:remarks,RECORDED_BY:user.username,RECEIVED_BY:"",RECEIVED_DATE:"",CREATED_AT:new Date()};
    sh.appendRow(PRODUCTION_TRANSFER_HISTORY_HEADERS_.map(k=>data[k]===undefined?"":data[k]));
    return {success:true,message:"Transfer recorded. Awaiting receiving section confirmation.",transferId:data.TRANSFER_ID};
  } catch(e) {return {success:false,message:e.message||String(e)};} finally {try{lock.releaseLock();}catch(ignore){}}
}
function productionHistoryTransferredQty_(routeId) { const sh=productionHistorySheet_("PRODUCTION_TRANSFER_HISTORY",PRODUCTION_TRANSFER_HISTORY_HEADERS_),v=sh.getDataRange().getValues(),h=productionHistoryMap_(sh);let total=0;for(let r=1;r<v.length;r++)if(String(v[r][h.ROUTE_ID]||"")===String(routeId))total+=Number(v[r][h.QTY_TRANSFERRED]||0);return total; }
function confirmProductionTransferReceived(payload) {
  const lock=LockService.getScriptLock();
  try {
    lock.waitLock(30000);payload=payload||{};const user=authorizeRole_(payload,["ADMIN"].concat(PRODUCTION_TL_ROLE_NAMES_));
    const sh=productionHistorySheet_("PRODUCTION_TRANSFER_HISTORY",PRODUCTION_TRANSFER_HISTORY_HEADERS_),v=sh.getDataRange().getValues(),h=productionHistoryMap_(sh),id=String(payload.transferId||"").trim(),date=String(payload.receivedDate||"").trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Select a valid received date.");
    for(let r=1;r<v.length;r++)if(String(v[r][h.TRANSFER_ID]||"")===id){
      if(String(v[r][h.RECEIVED_BY]||"").trim())throw new Error("This transfer has already been received.");
      if(user.role!=="ADMIN"){const tl=productionGetTLAssignment_(user.username);if(!tl||tl.section!==String(v[r][h.TO_SECTION]||"").trim().toUpperCase())throw new Error("Only the receiving section TL can confirm this transfer.");}
      sh.getRange(r+1,h.RECEIVED_BY+1).setValue(user.username);sh.getRange(r+1,h.RECEIVED_DATE+1).setValue(date);
      return {success:true,message:"Transfer receipt confirmed."};
    }
    throw new Error("Transfer record was not found.");
  } catch(e) {return {success:false,message:e.message||String(e)};} finally {try{lock.releaseLock();}catch(ignore){}}
}
function getProductionItemHistory(payload) {
  try {
    const user=authorizeRole_(payload,PRODUCTION_MONITOR_READ_ROLES_),routeId=String(payload.routeId||"").trim();
    const route=productionHistoryRoute_(routeId);
    if(productionIsTLRole_(user.role))productionHistoryRequireRouteAccess_(user,route,true);
    const cs=productionHistorySheet_("PRODUCTION_COMPLETION_HISTORY",PRODUCTION_COMPLETION_HISTORY_HEADERS_),cv=cs.getDataRange().getValues(),ch=productionHistoryMap_(cs),completions=[];
    for(let r=1;r<cv.length;r++)if(String(cv[r][ch.ROUTE_ID]||"")===routeId){const x=cv[r];completions.push({completionId:String(x[ch.COMPLETION_ID]||""),qty:Number(x[ch.QTY_DONE]||0),date:productionDate_(x[ch.COMPLETION_DATE]),remarks:String(x[ch.REMARKS]||""),recordedBy:String(x[ch.RECORDED_BY]||"")});}
    const ts=productionHistorySheet_("PRODUCTION_TRANSFER_HISTORY",PRODUCTION_TRANSFER_HISTORY_HEADERS_),tv=ts.getDataRange().getValues(),th=productionHistoryMap_(ts),transfers=[];
    for(let r=1;r<tv.length;r++)if(String(tv[r][th.ROUTE_ID]||"")===routeId){const x=tv[r];transfers.push({transferId:String(x[th.TRANSFER_ID]||""),fromSection:String(x[th.FROM_SECTION]||""),toSection:String(x[th.TO_SECTION]||""),qty:Number(x[th.QTY_TRANSFERRED]||0),date:productionDate_(x[th.TRANSFER_DATE]),remarks:String(x[th.REMARKS]||""),recordedBy:String(x[th.RECORDED_BY]||""),receivedBy:String(x[th.RECEIVED_BY]||""),receivedDate:productionDate_(x[th.RECEIVED_DATE])});}
    return {success:true,route:route,completions:completions,transfers:transfers};
  } catch(e) {return {success:false,message:e.message||String(e)};}
}


function skipProductionTLItem(payload) {
  const lock=LockService.getScriptLock();
  try {
    lock.waitLock(30000);payload=payload||{};
    const user=authorizeRole_(payload,PRODUCTION_TL_ROLE_NAMES_);
    const route=productionHistoryRoute_(payload.routeId),tl=productionGetTLAssignment_(user.username);
    if(!tl||tl.section!==route.section)throw new Error("You can only skip items in your assigned section.");
    if(!route.required)throw new Error("This item is already marked Not Required.");
    const reason=String(payload.reason||"").trim();
    if(reason.length<3)throw new Error("Please enter a reason of at least 3 characters.");
    if(reason.length>1000)throw new Error("Reason must be 1,000 characters or fewer.");
    const h=productionHeaderMap_(route.sheet),now=new Date();
    route.sheet.getRange(route.row,h.REQUIRED+1).setValue(false);
    route.sheet.getRange(route.row,h.STATUS+1).setValue("SKIPPED");
    route.sheet.getRange(route.row,h.REMARKS+1).setValue("NOT REQUIRED: "+reason);
    route.sheet.getRange(route.row,h.UPDATED_AT+1).setValue(now);
    route.sheet.getRange(route.row,h.UPDATED_BY+1).setValue(user.username);
    return {success:true,message:"Item marked Not Required for "+route.section+"."};
  } catch(e) {return {success:false,message:e.message||String(e)};}
  finally {try{lock.releaseLock();}catch(ignore){}}
}
