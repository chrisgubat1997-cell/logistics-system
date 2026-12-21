/* LOGIS-TECH — Production Staff / TL workspace APIs.
 * Staff assigns each posted JO item to one or more section TLs.
 * TL reads only their own assigned routes.
 */
function productionStaffGetAssignmentData(payload) {
  try {
    const user = authorizeRole_(payload, ["ADMIN", "PRODUCTION STAFF"]);
    const so = getSheet(CONFIG.SHEETS.SALES_ORDERS).getDataRange().getValues();
    const it = getSheet(CONFIG.SHEETS.SALES_ORDER_ITEMS).getDataRange().getValues();
    if (so.length < 2 || it.length < 2) return {success:true,items:[],tlAssignments:[],sections:PRODUCTION_SECTIONS_};
    const sh = so[0].map(v=>String(v||"").trim().toUpperCase());
    const ih = it[0].map(v=>String(v||"").trim().toUpperCase());
    const si=n=>sh.indexOf(n), ii=n=>ih.indexOf(n);
    const soNo=si("SO_NUMBER"), post=si("POSTED_TO_PRODUCTION");
    const jo=si("JOB_ORDER")>=0?si("JOB_ORDER"):si("JO");
    const client=si("CLIENT_NAME")>=0?si("CLIENT_NAME"):si("CLIENT");
    const posted={};
    for(let r=1;r<so.length;r++){
      const n=String(so[r][soNo]||"").trim();
      if(n && (post<0 || plantIsPostedToProduction_(so[r][post]))) posted[n]={jobOrder:jo>=0?String(so[r][jo]||""):"",clientName:client>=0?String(so[r][client]||""):""};
    }
    const routeSh=productionRoutingSheet_(),rv=routeSh.getDataRange().getValues(),rh=productionHeaderMap_(routeSh),byItem={};
    for(let r=1;r<rv.length;r++){
      const id=String(rv[r][rh.SO_ITEM_ID]||"").trim(); if(!id)continue;
      (byItem[id]||(byItem[id]=[])).push({routeId:String(rv[r][rh.ROUTE_ID]||""),section:String(rv[r][rh.SECTION]||""),required:String(rv[r][rh.REQUIRED]).toUpperCase()==="TRUE",assignedUsername:String(rv[r][rh.ASSIGNED_USERNAME]||""),status:String(rv[r][rh.STATUS]||"NOT STARTED")});
    }
    const idCol=ii("SO_ITEM_ID")>=0?ii("SO_ITEM_ID"):ii("ITEM_ID"), items=[];
    for(let r=1;r<it.length;r++){
      const row=it[r],soNumber=String(row[ii("SO_NUMBER")]||"").trim(),order=posted[soNumber];
      if(!order)continue;
      const id=String(row[idCol]||"").trim(); if(!id)continue;
      items.push({soItemId:id,soNumber:soNumber,jobOrder:order.jobOrder,clientName:order.clientName,itemNumber:ii("ITEM_NUMBER")>=0?String(row[ii("ITEM_NUMBER")]||""):"",itemName:ii("ITEM_NAME")>=0?String(row[ii("ITEM_NAME")]||""):"",orderedQty:ii("QTY")>=0?Number(row[ii("QTY")]||0):0,routes:byItem[id]||[]});
    }
    const tlSh=productionTLMapSheet_(),tv=tlSh.getDataRange().getValues(),th=productionHeaderMap_(tlSh),tls=[];
    for(let r=1;r<tv.length;r++){
      if(String(tv[r][th.ACTIVE]||"TRUE").trim().toUpperCase()==="FALSE")continue;
      tls.push({username:String(tv[r][th.USERNAME]||""),fullName:String(tv[r][th.FULL_NAME]||""),section:String(tv[r][th.SECTION]||"")});
    }
    return {success:true,items:items,tlAssignments:tls,sections:PRODUCTION_SECTIONS_,authorizedUser:user.username};
  } catch(e) { return {success:false,message:e.message||String(e),items:[],tlAssignments:[]}; }
}

function productionStaffAssignItem(payload) {
  const lock=LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    const user=authorizeRole_(payload,["ADMIN","PRODUCTION STAFF"]);
    const id=String(payload.soItemId||"").trim();
    const assignments=Array.isArray(payload.assignments)?payload.assignments:[];
    if(!id)throw new Error("Select a JO item.");
    if(!assignments.length)throw new Error("Assign the item to at least one Production TL.");
    const item=productionGetItemContext_(id);
    const soValues=getSheet(CONFIG.SHEETS.SALES_ORDERS).getDataRange().getValues();
    const soHeaders=soValues[0].map(v=>String(v||"").trim().toUpperCase());
    const soNumberIndex=soHeaders.indexOf("SO_NUMBER"),postIndex=soHeaders.indexOf("POSTED_TO_PRODUCTION"),joIndex=soHeaders.indexOf("JOB_ORDER")>=0?soHeaders.indexOf("JOB_ORDER"):soHeaders.indexOf("JO");
    if(soNumberIndex<0)throw new Error("SALES_ORDERS is missing its SO_NUMBER column.");
    let actualJO="";let postedFound=false;
    for(let r=1;r<soValues.length;r++)if(String(soValues[r][soNumberIndex]||"").trim()===item.soNumber){postedFound=postIndex<0||plantIsPostedToProduction_(soValues[r][postIndex]);actualJO=joIndex>=0?String(soValues[r][joIndex]||""):"";break;}
    if(!postedFound)throw new Error("Only JO items from Sales Orders posted to Production can be assigned.");
    const sh=productionRoutingSheet_(),values=sh.getDataRange().getValues(),h=productionHeaderMap_(sh);
    const now=new Date(),seen={};
    assignments.forEach(a=>{
      const section=productionNormSection_(a.section),username=String(a.username||"").trim();
      if(!section||!username)throw new Error("Each assignment needs a valid section and TL.");
      if(seen[section])throw new Error("Only one TL can be assigned per section for this JO item.");
      seen[section]=true;
      const tl=productionGetTLAssignment_(username);
      if(!tl||tl.section!==section)throw new Error("The selected TL is not actively assigned to "+section+".");
      let rowNo=-1;
      for(let r=1;r<values.length;r++){
        if(String(values[r][h.SO_ITEM_ID]||"").trim()===id&&String(values[r][h.SECTION]||"").trim().toUpperCase()===section){rowNo=r+1;break;}
      }
      if(rowNo<0){
        const obj={ROUTE_ID:Utilities.getUuid(),SO_ITEM_ID:id,SO_NUMBER:item.soNumber,JO_NUMBER:actualJO,ITEM_NUMBER:item.itemNumber,ITEM_NAME:item.itemName,SECTION:section,REQUIRED:true,ASSIGNED_USERNAME:username,STATUS:"NOT STARTED",STARTED_DATE:"",COMPLETED_DATE:"",REMARKS:"",UPDATED_AT:now,UPDATED_BY:user.username,CREATED_AT:now,CREATED_BY:user.username,USES_WAREHOUSE_STOCK_BOX:false};
        sh.appendRow(PRODUCTION_ROUTE_HEADERS_.map(k=>obj[k]===undefined?"":obj[k]));
      } else {
        sh.getRange(rowNo,h.REQUIRED+1).setValue(true);
        sh.getRange(rowNo,h.ASSIGNED_USERNAME+1).setValue(username);
        sh.getRange(rowNo,h.UPDATED_AT+1).setValue(now);
        sh.getRange(rowNo,h.UPDATED_BY+1).setValue(user.username);
      }
    });
    const latest=sh.getDataRange().getValues();
    for(let r=1;r<latest.length;r++){
      if(String(latest[r][h.SO_ITEM_ID]||"").trim()!==id)continue;
      const sec=String(latest[r][h.SECTION]||"").trim().toUpperCase();
      if(String(latest[r][h.REQUIRED]).toUpperCase()==="TRUE"&&!seen[sec]&&String(latest[r][h.ASSIGNED_USERNAME]||"").trim()){
        sh.getRange(r+1,h.ASSIGNED_USERNAME+1).setValue("");
        sh.getRange(r+1,h.UPDATED_AT+1).setValue(now);
        sh.getRange(r+1,h.UPDATED_BY+1).setValue(user.username);
      }
    }
    return {success:true,message:"JO item assignment saved.",soItemId:id,assignedSections:Object.keys(seen)};
  } catch(e) { return {success:false,message:e.message||String(e)}; }
  finally { try{lock.releaseLock();}catch(ignore){} }
}
