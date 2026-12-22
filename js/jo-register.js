/* LOGIS-TECH JO Register. Server validates session, username and role for every request. */
(function () {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbyC7CzJL5zRf607d9q_ru93UeAoeeZqkBZMDpKo-XQzKBrS6KKXRFQYMY7c8O9o9lrX/exec";
  let initialized = false;
  let orders = [];
  let selectedCard = "all";
  const $ = function(id) { return document.getElementById(id); };
  function account() {
    try { const saved = JSON.parse(localStorage.getItem("logitechUser") || "{}"); return saved.account || saved.user || saved; }
    catch (error) { return {}; }
  }
  function token() { return String(account().sessionToken || account().session_token || "").trim(); }
  function currentRole() { const a=account(); return String(a.role || a.ROLE || a.accountType || a.account_type || a.type || "").trim().toUpperCase(); }
  function canManageJO() { return ["ADMIN","PRODUCTION","PRODUCTION STAFF"].includes(currentRole()); }
  function safe(value) { return String(value == null ? "" : value).replace(/[&<>"']/g, function(c) { return ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]; }); }
  function notice(message, kind) { const el=$("joNotice"); if(!el)return;el.textContent=message;el.className="jo-notice show "+(kind||""); }
  async function api(action, data) {
    const response = await fetch(API,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({action:action,data:Object.assign({},data||{},{sessionToken:token()})})});
    const raw=await response.text();let result;
    try{result=JSON.parse(raw)}catch(error){throw new Error("Invalid response from the database.")}
    if(!response.ok||!result||result.success===false)throw new Error(result&&(result.message||result.error)||"Request failed.");
    return result;
  }
  function fmtDate(value) {
    const raw=String(value||"").trim();if(!raw)return "—";
    const m=raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(m)return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),12).toLocaleDateString("en-PH",{year:"numeric",month:"short",day:"2-digit"});
    const date=new Date(raw);return isNaN(date.getTime())?raw:date.toLocaleDateString("en-PH",{year:"numeric",month:"short",day:"2-digit"});
  }
  function filteredOrders() {
    const q=String($("joSearch")&&$("joSearch").value||"").trim().toLowerCase();
    const joFilter=String($("joStatusFilter")&&$("joStatusFilter").value||"all");
    const adjustmentFilter=String($("joAdjustmentFilter")&&$("joAdjustmentFilter").value||"all");
    return orders.filter(function(so){
      const hasJO=String(so.jobOrder||"").trim()!=="";
      const adjusted=!!so.deliveryDateAdjusted;
      if(joFilter==="assigned"&&!hasJO)return false;
      if(joFilter==="pending"&&hasJO)return false;
      if(adjustmentFilter==="adjusted"&&!adjusted)return false;
      if(adjustmentFilter==="not-adjusted"&&adjusted)return false;
      return !q||[so.soNumber,so.clientName,so.project,so.poNumber,so.jobOrder].some(function(v){return String(v||"").toLowerCase().includes(q);});
    });
  }
  function render() {
    const total=orders.length;
    const assigned=orders.filter(function(so){return String(so.jobOrder||"").trim()!=="";}).length;
    const adjusted=orders.filter(function(so){return !!so.deliveryDateAdjusted;}).length;
    [["joTotalCard",total],["joAssignedCard",assigned],["joPendingCard",total-assigned],["joAdjustedCard",adjusted],["joNotAdjustedCard",total-adjusted]].forEach(function(pair){if($(pair[0]))$(pair[0]).textContent=String(pair[1]);});
    const tbody=$("joRows");if(!tbody)return;
    const list=filteredOrders();
    if(!list.length){tbody.innerHTML='<tr><td colspan="9" class="jo-empty">'+(orders.length?'No Sales Orders match your filters.':'No Sales Orders were found.')+'</td></tr>';}
    else tbody.innerHTML=list.map(function(so){
      const hasJO=String(so.jobOrder||"").trim()!=="";
      const dateAvailable=so.deliveryDateColumnAvailable!==false;
      const adjusted=!!so.deliveryDateAdjusted;
      const currentDate=String(so.requiredDeliveryDate||"");
      const canManage=canManageJO();
      return '<tr data-so="'+safe(so.soNumber)+'">'+
        '<td><div class="jo-so-number">'+safe(so.soNumber)+'</div><div class="jo-project">Created: '+safe(fmtDate(so.dateCreation))+'</div></td>'+
        '<td><div class="jo-client">'+safe(so.clientName||"—")+'</div><div class="jo-project">'+safe(so.project||"No project specified")+'</div></td>'+
        '<td>'+safe(so.poNumber||"—")+'</td>'+
        '<td class="jo-date-text">'+safe(fmtDate(currentDate))+'</td>'+
        '<td>'+(hasJO?'<div class="jo-client">'+safe(so.jobOrder)+'</div>':'<span class="jo-muted">Not assigned</span>')+'</td>'+
        '<td><span class="jo-status '+(hasJO?'jo-status-assigned':'jo-status-pending')+'">'+(hasJO?'With JO':'Without JO')+'</span></td>'+
        '<td><span class="jo-status '+(adjusted?'jo-status-adjusted':'jo-status-none')+'">'+(adjusted?'Adjusted':'Not Adjusted')+'</span>'+(adjusted&&so.deliveryDateAdjustedAt?'<div class="jo-project">Updated: '+safe(fmtDate(so.deliveryDateAdjustedAt))+'</div>':'')+'</td>'+
        '<td class="jo-date-text">'+safe(adjusted?fmtDate(currentDate):'—')+'</td>'+
        '<td><button type="button" class="jo-action-btn" data-jo-action="'+safe(so.soNumber)+'" '+(!canManage?'disabled title="Only Admin and Production accounts can assign JO or adjust RDD"':'')+' '+(!dateAvailable?'data-date-unavailable="true"':'')+'>'+(hasJO?'ADJUST RDD':'ASSIGN JO / ADJUST RDD')+'</button></td></tr>';
    }).join("");
    $("joCount").textContent=list.length+" of "+orders.length+" Sales Order"+(orders.length===1?"":"s");
  }
  const DATA_CACHE_TTL = 30000;
  let lastLoadedAt = 0;
  let loadPromise = null;
  async function load(options) {
    options = options || {};
    if (loadPromise) return loadPromise;
    const hasCachedRows = lastLoadedAt > 0;
    const refresh=$("joRefreshBtn");
    if(refresh){refresh.disabled=true;refresh.textContent="Loading…";}
    if(!hasCachedRows && $("joRows"))$("joRows").innerHTML='<tr><td colspan="7" class="jo-empty">Loading Sales Orders…</td></tr>';
    if(!hasCachedRows) notice("Loading Sales Orders from the database…","");
    else if(!options.silent) notice("Refreshing Sales Orders…","");
    loadPromise = (async function(){
      try{
        const result=await api("getJORegisterData",{});
        orders=Array.isArray(result.salesOrders)?result.salesOrders:[];
        lastLoadedAt=Date.now();
        render();
        notice(orders.length+" Sales Order"+(orders.length===1?"":"s")+" loaded, including assigned and unassigned JO records.","success");
      }catch(error){
        if(!hasCachedRows){
          orders=[];render();
          if($("joRows"))$("joRows").innerHTML='<tr><td colspan="7" class="jo-empty">Could not load Sales Orders. Check your session and Production account access.</td></tr>';
          notice("Unable to load JO Register: "+error.message,"error");
        } else {
          notice("Showing previously loaded records. Refresh failed: "+error.message,"error");
        }
      }finally{
        loadPromise=null;
        if(refresh){refresh.disabled=false;refresh.textContent="↻ Refresh";}
      }
    })();
    return loadPromise;
  }
  let assignmentItems=[], assignmentTLs=[], assignmentSections=[];
  async function loadStaffAssignments(){
    const panel=$("joStaffRouting");
    if(!panel)return;
    const role=currentRole();
    if(!["ADMIN","PRODUCTION STAFF"].includes(role)){panel.hidden=true;return;}
    panel.hidden=false;
    const host=$("joStaffRoutingList"),note=$("joStaffRoutingNotice");
    if(note)note.textContent="Loading posted JO item assignments…";
    try{
      const data=await api("productionStaffGetAssignmentData",{});
      assignmentItems=data.items||[];assignmentTLs=data.tlAssignments||[];assignmentSections=data.sections||[];
      renderStaffAssignments();
      if(note)note.textContent=assignmentItems.length+" JO item(s) · "+assignmentTLs.length+" active TL assignment(s) available.";
    }catch(e){if(note)note.textContent="Unable to load item assignments: "+e.message;if(host)host.innerHTML="";}
  }
  function renderStaffAssignments(){
    const host=$("joStaffRoutingList");if(!host)return;
    if(!assignmentItems.length){host.innerHTML='<div class="jo-staff-empty">No posted JO items found. Post a Sales Order to Production first.</div>';return;}
    host.innerHTML=assignmentItems.map(item=>{
      const routes=item.routes||[];
      const sections=assignmentSections.filter(section=>assignmentTLs.some(t=>t.section===section)||routes.some(r=>r.section===section&&r.required));
      const sectionHtml=sections.map(section=>{
        const current=routes.find(r=>r.section===section&&r.required);
        const options=assignmentTLs.filter(t=>t.section===section).map(t=>'<option value="'+safe(t.username)+'" '+(current&&current.assignedUsername===t.username?'selected':'')+'>'+safe(t.fullName||t.username)+' (@'+safe(t.username)+')</option>').join("");
        return '<label>'+safe(section)+'<select data-staff-section="'+safe(section)+'"><option value="">Not assigned</option>'+options+'</select></label>';
      }).join("");
      return '<article class="jo-staff-item" data-staff-item="'+safe(item.soItemId)+'"><div class="jo-staff-item-head"><div><strong>'+safe(item.jobOrder||"JO not set")+' · Item '+safe(item.itemNumber||"—")+' — '+safe(item.itemName)+'</strong><small>'+safe(item.soNumber)+' · '+safe(item.clientName)+' · Ordered Qty '+safe(item.orderedQty)+'</small></div></div>'+(sectionHtml?'<div class="jo-staff-section-grid">'+sectionHtml+'</div>':'<div class="jo-staff-empty">No active TL accounts are configured for any section. Ask Admin to create TL accounts and assign their sections in Production Setup.</div>')+'<div class="jo-staff-item-foot"><button type="button" class="jo-staff-save" data-staff-save '+(!sections.length?'disabled':'')+'>Save TL Assignment</button></div></article>';
    }).join("");
  }
  async function saveStaffAssignment(card){
    const item=assignmentItems.find(x=>x.soItemId===card.dataset.staffItem);if(!item)return;
    const assignments=Array.from(card.querySelectorAll("[data-staff-section]")).filter(s=>s.value).map(s=>({section:s.dataset.staffSection,username:s.value}));
    const btn=card.querySelector("[data-staff-save]");btn.disabled=true;btn.textContent="SAVING…";
    try{await api("productionStaffAssignItem",{soItemId:item.soItemId,jobOrder:item.jobOrder||"",assignments:assignments});notice("TL assignment saved for "+(item.jobOrder||item.soNumber)+".","success");await loadStaffAssignments();}
    catch(e){notice("Assignment not saved: "+e.message,"error");}
    finally{if(btn){btn.disabled=false;btn.textContent="Save TL Assignment";}}
  }
  let activeOrder = null;
  function openActionModal(soNumber, button) {
    if(!canManageJO()){notice("Only Admin and Production accounts can assign JO or adjust RDD.","error");return;}
    activeOrder = orders.find(function(so){return String(so.soNumber)===String(soNumber);});
    if(!activeOrder)return;
    const hasJO=String(activeOrder.jobOrder||"").trim()!=="";
    const dateAvailable=activeOrder.deliveryDateColumnAvailable!==false;
    $("joModalTitle").textContent=hasJO?"Adjust Required Delivery Date":"Assign JO Number / Adjust RDD";
    $("joModalSubtitle").textContent=hasJO?"Update the required delivery date for this Sales Order.":"Enter the manual JO Number and, if needed, adjust the required delivery date.";
    $("joModalSO").textContent="Sales Order: "+String(activeOrder.soNumber||"—")+"  •  "+String(activeOrder.clientName||"");
    $("joModalJOField").hidden=hasJO;
    $("joModalJONumber").value="";
    $("joModalJONumber").required=!hasJO;
    $("joModalRDD").value=String(activeOrder.requiredDeliveryDate||"");
    $("joModalRDD").disabled=!dateAvailable;
    $("joModalRDD").title=dateAvailable?"":"No delivery-date column exists in SALES_ORDERS";
    $("joModalSave").disabled=false;
    $("joModalSave").textContent="Save Changes";
    $("joActionModal").hidden=false;
    $("joActionModal").dataset.soNumber=String(activeOrder.soNumber);
    $("joActionModal").dataset.adjustmentOnly=hasJO?"true":"false";
    if(!hasJO)$("joModalJONumber").focus({preventScroll:true});else if(dateAvailable)$("joModalRDD").focus({preventScroll:true});
  }
  function closeActionModal() {
    $("joActionModal").hidden=true;
    activeOrder=null;
  }
  async function saveModal(event) {
    if(event)event.preventDefault();
    const modal=$("joActionModal");
    const soNumber=modal.dataset.soNumber||"";
    const adjustmentOnly=modal.dataset.adjustmentOnly==="true";
    const joInput=$("joModalJONumber");
    const jobOrder=String(joInput.value||"").trim();
    const dateInput=$("joModalRDD");
    const deliveryDate=String(dateInput.value||"").trim();
    if(!adjustmentOnly&&!jobOrder){notice("Enter a manual JO Number for "+soNumber+".","error");joInput.focus();return;}
    if(jobOrder.length>100||/[\r\n]/.test(jobOrder)){notice("JO Number must be a single line with 100 characters or fewer.","error");joInput.focus();return;}
    const button=$("joModalSave");button.disabled=true;button.textContent="SAVING…";
    try{
      const result=await api("updateJORegisterEntry",{soNumber:soNumber,jobOrder:jobOrder,deliveryDate:deliveryDate,adjustmentOnly:adjustmentOnly});
      closeActionModal();
      notice(result.message||("Saved "+soNumber+"."),"success");
      await load();
    }catch(error){notice("Not saved: "+error.message,"error");button.disabled=false;button.textContent="Save Changes";}
  }
  function syncCards() {
    document.querySelectorAll("[data-jo-card]").forEach(function(button){
      const active=button.getAttribute("data-jo-card")===selectedCard;
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",active?"true":"false");
    });
  }
  async function initialize() {
    if(!token()){notice("Login session not found. Please log in again.","error");if($("joRows"))$("joRows").innerHTML='<tr><td colspan="7" class="jo-empty">Please log in again to use JO Register.</td></tr>';return;}
    if(!initialized){
      initialized=true;
      // Keep the modal outside transformed/scrollable app containers so it overlays the viewport without moving the page.
      const actionModal=$("joActionModal");
      if(actionModal&&actionModal.parentElement!==document.body)document.body.appendChild(actionModal);
      if($("joRefreshBtn"))$("joRefreshBtn").addEventListener("click",load);
      if($("joStaffRoutingRefresh"))$("joStaffRoutingRefresh").addEventListener("click",loadStaffAssignments);
      if($("joStaffRoutingList"))$("joStaffRoutingList").addEventListener("click",function(event){const b=event.target.closest("[data-staff-save]");if(b){const card=b.closest("[data-staff-item]");if(card)saveStaffAssignment(card);}});
      if($("joSearch"))$("joSearch").addEventListener("input",render);
      if($("joStatusFilter"))$("joStatusFilter").addEventListener("change",function(){selectedCard="all";syncCards();render();});
      if($("joAdjustmentFilter"))$("joAdjustmentFilter").addEventListener("change",function(){selectedCard="all";syncCards();render();});
      document.querySelectorAll("[data-jo-card]").forEach(function(button){button.addEventListener("click",function(){
        selectedCard=button.getAttribute("data-jo-card")||"all";
        if($("joStatusFilter"))$("joStatusFilter").value=["assigned","pending"].includes(selectedCard)?selectedCard:"all";
        if($("joAdjustmentFilter"))$("joAdjustmentFilter").value=["adjusted","not-adjusted"].includes(selectedCard)?selectedCard:"all";
        syncCards();render();
      });});
      if($("joRows"))$("joRows").addEventListener("click",function(event){const button=event.target.closest("[data-jo-action]");if(button&&!button.disabled)openActionModal(button.getAttribute("data-jo-action"),button);});
      if($("joActionForm"))$("joActionForm").addEventListener("submit",saveModal);
      ["joModalClose","joModalCancel"].forEach(function(id){if($(id))$(id).addEventListener("click",closeActionModal);});
      if($("joActionModal"))$("joActionModal").addEventListener("click",function(event){if(event.target===$("joActionModal"))closeActionModal();});
      document.addEventListener("keydown",function(event){if(event.key==="Escape"&&$("joActionModal")&&!$("joActionModal").hidden)closeActionModal();});
    }
    if (lastLoadedAt && Date.now() - lastLoadedAt < DATA_CACHE_TTL) {
      render();
      return;
    }
    await load({silent: orders.length > 0});
  }
  window.initializeJORegister=initialize;
})();