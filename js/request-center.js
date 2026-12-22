(function(){ "use strict";
const API="https://script.google.com/macros/s/AKfycbyC7CzJL5zRf607d9q_ru93UeAoeeZqkBZMDpKo-XQzKBrS6KKXRFQYMY7c8O9o9lrX/exec";
function ready(fn){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",fn);else fn();}
function account(){try{const x=JSON.parse(localStorage.getItem("logitechUser")||"{}");return x.account||x.user||x.profile||x;}catch(e){return {};}}
function token(){const a=account();return a.sessionToken||a.session_token||"";}
async function api(action,data){const response=await fetch(API,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({action:action,data:Object.assign({sessionToken:token()},data||{})})});const result=await response.json();if(!response.ok||result.success===false)throw new Error(result.message||result.error||"Request Center API failed.");return result;}
function filePayload(input){return Promise.all([...(input&&input.files||[])].map(file=>new Promise((resolve,reject)=>{if(file.size>5*1024*1024){reject(new Error(file.name+" exceeds the 5 MB per-file limit."));return;}const reader=new FileReader();reader.onload=()=>resolve({name:file.name,mimeType:file.type,base64:String(reader.result).split(",")[1]||""});reader.onerror=()=>reject(new Error("Unable to read "+file.name));reader.readAsDataURL(file);}))); }
function msg(el,text,error){el.textContent=text;el.className="rfp-form-message show"+(error?" error":"");}
ready(function(){
 const form=document.getElementById("rfpRequestForm");if(!form||form.dataset.bound==="1")return;form.dataset.bound="1";
 const $=id=>document.getElementById(id),company=$("rfpCompany"),department=$("rfpDepartment"),approver=$("rfpApprovingHead"),type=$("rfpType"),files=$("rfpFiles"),guide=$("rfpDocumentGuide"),message=$("rfpFormMessage");
 const a=account(),activeCompany=String(a.activeCompany||a.ACTIVE_COMPANY||a.defaultCompany||a.DEFAULT_COMPANY||"GREENMETAL").toUpperCase(),access=String(a.companyAccess||a.COMPANY_ACCESS||"").toUpperCase(),allowed=access==="BOTH"?["GREENMETAL","GREENLIGHT"]:access.split(/[,;|]/).filter(x=>["GREENMETAL","GREENLIGHT"].includes(x));
 if(a.fullName||a.FULL_NAME)$("rfpRequestorName").value=a.fullName||a.FULL_NAME;
 if(a.email||a.EMAIL)$("rfpRequestorEmail").value=a.email||a.EMAIL;
 [...company.options].forEach(o=>{if(o.value)o.hidden=allowed.length?!allowed.includes(o.value):o.value!==activeCompany;});
 company.value=activeCompany;company.disabled=allowed.length<2;
 if(a.department||a.DEPARTMENT){const d=[...department.options].find(o=>o.value.toLowerCase()===String(a.department||a.DEPARTMENT).toLowerCase());if(d)department.value=d.value;}
 function approvers(){const list=Array.isArray(window.LOGISTECH_ACTIVE_DEPARTMENT_APPROVERS)?window.LOGISTECH_ACTIVE_DEPARTMENT_APPROVERS:[],matches=list.filter(x=>x&&x.active!==false&&String(x.department||"").toLowerCase()===department.value.toLowerCase()&&(!x.company||String(x.company).toUpperCase()===company.value));approver.innerHTML='<option value="">'+(department.value?"Select approving head":"Select department first")+'</option>';matches.forEach(x=>{const o=document.createElement("option");o.value=x.userId||x.email||x.fullName;o.textContent=x.fullName||x.name||x.email;approver.appendChild(o);});approver.disabled=!matches.length;const hint=approver.parentElement.querySelector("small");if(hint)hint.textContent=matches.length?"Choose the active department approver.":"Approver list has not yet been configured by the administrator.";}
 company.addEventListener("change",approvers);department.addEventListener("change",approvers);approvers();
 const soInput=$("rfpSalesOrder"),client=$("rfpClientName"),soList=$("rfpSalesOrderSuggestions");let soRows=[];
 const val=(r,keys)=>{for(const k of keys)if(r&&r[k]!=null&&r[k]!=="")return r[k];return "";};
 async function loadSO(){if(!window.LogisTechCache||typeof window.LogisTechCache.getAll!=="function")return;try{soRows=await window.LogisTechCache.getAll("salesOrders")||[];const q=soInput.value.toLowerCase();soList.innerHTML="";soRows.filter(r=>String(val(r,["SO_NUMBER","soNumber","so_number"])).toLowerCase().includes(q)).slice(0,30).forEach(r=>{const o=document.createElement("option");o.value=val(r,["SO_NUMBER","soNumber","so_number"]);o.label=val(r,["CLIENT_NAME","clientName","CLIENT"]);soList.appendChild(o);});}catch(e){console.warn(e);}}
 soInput.addEventListener("input",loadSO);soInput.addEventListener("change",()=>{const r=soRows.find(x=>String(val(x,["SO_NUMBER","soNumber","so_number"])).toLowerCase()===soInput.value.toLowerCase());if(r)client.value=val(r,["CLIENT_NAME","clientName","CLIENT"]);});loadSO();
 const requirements={"Subcon Payment Request":["Approved subcontractor / project authorization and internal approval.","Subcontractor billing, accomplishment / progress billing, invoice and applicable tax documents.","Signed approvals and required original billing documents must be received in hard copy before processing."],"TPC Request":["Approved TPC / project request and applicable internal approval.","TPC supporting computation, quotation / billing and related external documents.","Signed approval and required original supporting documents must be received in hard copy before processing."],"Manpower Agency Payments":["Approved manpower requirement / service agreement and department approval.","Agency billing, employee deployment / attendance summary and invoice.","Signed approval and original agency billing documents must be received in hard copy before processing."],"Reimbursement":["Approved expense / business purpose and applicable department approval.","Official receipts, invoices and expense breakdown under the claimant’s name, where applicable.","Original receipts and signed approvals must be submitted in hard copy when required by Finance."],"OPEX - Non-PO Transactions":["Department justification and approval for the non-PO transaction.","Supplier invoice, billing statement, quotation or other payee support.","Signed approvals and required original documents must be received in hard copy before processing."],"Cash Advance (CA)":["Approved activity / purpose, requested amount and expected liquidation date.","Budget / cost breakdown and any available quotation or activity support.","Signed cash-advance approval and required original documents must be received before release."],"Revolving Fund (RF)":["Fund custodian request, purpose and replenishment / adjustment justification.","Expense summary, receipts and fund balance / reconciliation support.","Original receipts and signed replenishment documents must be submitted as required by Finance."],"CA Liquidation":["Cash advance reference number and approved cash advance details.","Expense liquidation report, official receipts / invoices and return-of-cash proof, if applicable.","Original receipts and signed liquidation report must be submitted to Finance."]};
 function renderGuide(){const r=requirements[type.value];[...guide.children].forEach((el,i)=>{const p=el.querySelector("p");if(p)p.textContent=r?r[i]:"Select a Type to review the applicable document requirements.";});}
 type.addEventListener("change",renderGuide);
 files.addEventListener("change",()=>{const chosen=[...files.files],bad=chosen.filter(f=>!(f.type.startsWith("image/")||f.type==="application/pdf"));$("rfpFileNames").textContent=bad.length?"Only image and PDF files are allowed.":chosen.length?chosen.map(f=>f.name).join(" · "):"Images and PDF files only · Multiple files allowed";if(bad.length)files.value="";});
 form.addEventListener("submit",async e=>{e.preventDefault();message.className="rfp-form-message";if(!form.reportValidity())return;if(!approver.value){msg(message,"An active department approver must be configured before this request can be submitted.",true);approver.focus();return;}const submit=form.querySelector('[type="submit"]');submit.disabled=true;submit.textContent="Submitting…";try{const data=Object.fromEntries(new FormData(form).entries());data.company=company.value;data.type=type.value;data.requestType=form.elements.requestType.value;data.approvingHead=approver.options[approver.selectedIndex].text;data.amount=Number(data.amount);data.files=await filePayload(files);const result=await api("requestCenterSubmitRfp",data);msg(message,result.message||("Submitted successfully: "+result.requestNo+". Your request has been saved."),false);form.reset();company.value=activeCompany;approvers();$("rfpFileNames").textContent="Images and PDF files only · Multiple files allowed";document.dispatchEvent(new Event("logistech:request-center-updated"));}catch(err){msg(message,err.message,true);}finally{submit.disabled=false;submit.innerHTML='Submit request <span>→</span>'; }});
 if(window.LogisTechDrafts)window.LogisTechDrafts.mount({module:"REQUEST_CENTER_RFP",api:api,root:form});
});
window.LogisTechRequestCenterAPI={api:api,account:account,token:token,filePayload:filePayload};
})();

/* Personal Request Center workspace: compact, filterable tables for the signed-in account. */
(function(){
 "use strict";
 function ready(fn){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",fn);else fn();}
 ready(async function(){
  const api=window.LogisTechRequestCenterAPI&&window.LogisTechRequestCenterAPI.api;
  const requestList=document.getElementById("myRequestList"),caList=document.getElementById("myCaList");
  if(!api||!requestList||!caList)return;
  const money=n=>"₱"+(Number(n)||0).toLocaleString("en-PH",{minimumFractionDigits:2,maximumFractionDigits:2});
  const date=v=>{if(!v)return "—";const d=new Date(v);return isNaN(d.getTime())?String(v):d.toLocaleDateString("en-PH");};
  const val=(r,...keys)=>{for(const k of keys)if(r&&r[k]!=null&&r[k]!=="")return r[k];return "";};
  function setupTable(host,key,headers,filters){
   host.className="request-table-host";
   host.innerHTML='<div class="request-table-toolbar"><select id="'+key+'Type" aria-label="Filter by type"><option value="">All types</option>'+filters.map(x=>'<option>'+x+'</option>').join("")+'</select><select id="'+key+'Status" aria-label="Filter by status"><option value="">All statuses</option><option>SUBMITTED</option><option>FOR APPROVAL</option><option>APPROVED</option><option>FOR ACCOUNTING</option><option>PROCESSING</option><option>FOR PAYMENT</option><option>DEPOSITED</option><option>PAID</option><option>RELEASED</option><option>COMPLETED</option><option>FOR LIQUIDATION</option><option>PARTIALLY LIQUIDATED</option><option>LIQUIDATED</option><option>RETURNED</option><option>REJECTED</option></select></div><div class="request-table-scroll"><table class="request-personal-table"><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join("")+'</tr></thead><tbody></tbody></table></div>';
   return {body:host.querySelector("tbody"),type:host.querySelector("#"+key+"Type"),status:host.querySelector("#"+key+"Status")};
  }
  const requestUI=setupTable(requestList,"myRequest",["Reference","Date","Request Type","Amount","Status"],["Request for Payment","Reimbursement","Cash Advance","Revolving Fund","Liquidation"]);
  const caUI=setupTable(caList,"myCa",["Reference","Purpose","Approved","Remaining Balance","Status"],["Cash Advance"]);
  function fillEmpty(body,cols,message){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=cols;td.className="request-table-empty";td.textContent=message;tr.appendChild(td);body.appendChild(tr);}
  function drawRequests(records){
   const type=requestUI.type.value.toLowerCase(),status=requestUI.status.value.toLowerCase();
   const filtered=records.filter(r=>(!type||String(val(r,"REQUEST_TYPE","TYPE","requestType","type","RECORD_TYPE")).toLowerCase().includes(type))&&(!status||String(val(r,"STATUS","status")).toLowerCase()===status));
   requestUI.body.innerHTML="";
   if(!filtered.length){fillEmpty(requestUI.body,5,records.length?"No requests match the selected filters.":"No submitted requests yet.");}
   filtered.forEach(r=>{const tr=document.createElement("tr"),values=[val(r,"REQUEST_NO","LIQUIDATION_NO","PAYMENT_REQUEST_NO","REIMBURSEMENT_NO","requestNo")||"—",date(val(r,"REQUEST_DATE","LIQUIDATION_DATE","requestDate")),val(r,"REQUEST_TYPE","TYPE","requestType","type","RECORD_TYPE")||"Request",money(val(r,"AMOUNT","TOTAL_EXPENSES","amount")),val(r,"STATUS","status")||"SUBMITTED"];values.forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.appendChild(td);});requestUI.body.appendChild(tr);});
  }
  function drawAdvances(advances){
   const status=caUI.status.value.toLowerCase();const filtered=advances.filter(x=>!status||String(val(x,"status","STATUS")||"FOR LIQUIDATION").toLowerCase()===status);
   caUI.body.innerHTML="";
   if(!filtered.length){fillEmpty(caUI.body,5,advances.length?"No cash advances match the selected filter.":"No cash advance records.");}
   filtered.forEach(x=>{const tr=document.createElement("tr"),values=[val(x,"requestNo","REQUEST_NO")||"Cash Advance",val(x,"purpose","PURPOSE")||"—",money(val(x,"approvedAmount","APPROVED_AMOUNT")),money(val(x,"remainingBalance","REMAINING_BALANCE")),val(x,"status","STATUS")||"FOR LIQUIDATION"];values.forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.appendChild(td);});caUI.body.appendChild(tr);});
  }
  let records=[],advances=[];
  async function load(){
   try{
    const [mine,ca]=await Promise.all([api("requestCenterGetMyRequests"),api("requestCenterGetCashAdvances")]);
    records=mine.records||[];advances=ca.advances||[];
    document.getElementById("myRequestCount").textContent=records.length;
    document.getElementById("myCaCount").textContent=advances.length;
    document.getElementById("myCaOutstanding").textContent=money(advances.reduce((s,x)=>s+Number(x.approvedAmount||0),0));
    document.getElementById("myCaBalance").textContent=money(advances.reduce((s,x)=>s+Number(x.remainingBalance||0),0));
    drawRequests(records);drawAdvances(advances);
   }catch(err){requestUI.body.innerHTML="";fillEmpty(requestUI.body,5,err.message||"Unable to load your requests.");}
  }
  requestUI.type.addEventListener("change",()=>drawRequests(records));requestUI.status.addEventListener("change",()=>drawRequests(records));caUI.status.addEventListener("change",()=>drawAdvances(advances));
  load();document.addEventListener("logistech:request-center-updated",load);document.addEventListener("logistech:data-updated",load);
 });
})();

/* Separate Reimbursement and Request for Payment forms. */
(function(){
 "use strict";
 function ready(fn){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",fn);else fn();}
 ready(function(){
  const grid=document.querySelector("#requestCenterForms .request-type-grid");
  const api=window.LogisTechRequestCenterAPI&&window.LogisTechRequestCenterAPI.api;
  if(!grid||!api||grid.dataset.separateTypesReady==="1")return;
  grid.dataset.separateTypesReady="1";
  const oldPaymentCard=document.querySelector('#requestMyAccountView [data-request-open="paymentRequest"]');
  if(oldPaymentCard){oldPaymentCard.hidden=true;oldPaymentCard.style.display="none";}
  const legacyType=document.getElementById("rfpType");
  if(legacyType)[...legacyType.options].forEach(o=>{if(/Reimbursement|Cash Advance|Revolving Fund|CA Liquidation/i.test(o.text))o.remove();});
  const departments=["Finance","Sales","Marketing","HR","IT","Tender Management","Project Management","Inventory Management","Procurement","Logistics","Aftersales","Production"];
  const deptOptions=departments.map(x=>'<option>'+x+'</option>').join("");
  const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function addCard(title,desc,tag,id,icon){const article=document.createElement("article");article.className="request-type-card";article.innerHTML='<div class="request-card-icon"><span aria-hidden="true">'+icon+'</span></div><div class="request-card-copy"><span class="request-card-category">'+tag+'</span><h2>'+title+'</h2><p>'+desc+'</p></div><button type="button" class="request-card-action">Open '+title+' <span aria-hidden="true">→</span></button>';article.querySelector("button").addEventListener("click",()=>window.showPage&&window.showPage(id,null));grid.insertBefore(article,grid.querySelector(".request-card-liquidation")||null);}
  function createPage(id,title,description,fields,action){
   const page=document.createElement("div");page.id=id;page.className="page";
   page.innerHTML='<section class="request-detail-page rfp-page"><button type="button" class="request-back-button">← Back to Request Center</button><header class="rfp-header"><span class="request-eyebrow">REQUEST CENTER / FINANCE</span><h1>'+title+'</h1><p>'+description+'</p></header><form class="rfp-form" novalidate>'+fields+'<div class="rfp-submit-row"><p>Review your details and supporting documents before submission.</p><button type="submit" class="rfp-submit-button">Submit '+title+' <span>→</span></button></div><div class="rfp-form-message" role="status" aria-live="polite"></div></form></section>';
   page.querySelector(".request-back-button").addEventListener("click",()=>window.showPage&&window.showPage("requestCenterForms",null));
   const pageHost=document.querySelector('.main .content');
   if(!pageHost){console.error('Request Center page host .main .content was not found.');return;}
   pageHost.appendChild(page);
   const form=page.querySelector("form"),message=form.querySelector(".rfp-form-message"),fileInput=form.querySelector('input[type="file"]');
   form.addEventListener("submit",async e=>{
    e.preventDefault();if(!form.reportValidity())return;
    const submit=form.querySelector('[type="submit"]');submit.disabled=true;submit.textContent="Submitting…";
    try{
     const data=Object.fromEntries(new FormData(form).entries());
     const a=window.LogisTechRequestCenterAPI.account(),company=String(a.activeCompany||a.ACTIVE_COMPANY||a.defaultCompany||a.DEFAULT_COMPANY||"GREENMETAL").toUpperCase();
     data.company=company;data.amount=Number(data.amount);data.files=await window.LogisTechRequestCenterAPI.filePayload(fileInput);
     if(action==="requestCenterSubmitRfp" && title==="Cash Advance"){data.type="Cash Advance (CA)";data.payee=String(a.fullName||a.FULL_NAME||a.name||a.NAME||a.username||a.USERNAME||"Employee").trim();data.projectClass=String(data.projectClass||"Cash Advance").trim();}
     const result=await api(action,data);
     message.textContent=(result.message||"Submitted successfully.")+" Reference: "+(result.requestNo||"");message.className="rfp-form-message show";
     form.reset();document.dispatchEvent(new Event("logistech:request-center-updated"));
    }catch(err){message.textContent=err.message||String(err);message.className="rfp-form-message show error";}
    finally{submit.disabled=false;submit.textContent="Submit "+title;}
   });
   if(window.LogisTechDrafts)window.LogisTechDrafts.mount({module:id==="reimbursementRequest"?"REQUEST_CENTER_REIMBURSEMENT":id==="requestForPayment"?"REQUEST_CENTER_PAYMENT_REQUEST":"REQUEST_CENTER_CASH_ADVANCE",api:api,root:form});
  }
  const common='<section class="rfp-section"><div class="rfp-section-heading"><span>1</span><div><h2>Requestor & organization</h2><p>Confirm the department responsible for this request.</p></div></div><div class="rfp-fields"><label class="rfp-field"><span>Department <b>*</b></span><select name="department" required><option value="">Select department</option>'+deptOptions+'</select></label><label class="rfp-field"><span>Approving Head <b>*</b></span><input name="approvingHead" required placeholder="Name of department approver"></label></div></section>';
  const docs='<section class="rfp-section"><div class="rfp-section-heading"><span>3</span><div><h2>Supporting documents</h2><p>Attach receipts, invoices, billing statements, quotations or other supporting files.</p></div></div><label class="rfp-upload"><span class="rfp-upload-icon">↑</span><strong>Supporting Documents</strong><span>Images and PDF files · maximum 5 MB per file</span><input type="file" name="files" accept="image/*,application/pdf" multiple></label></section>';
  const reimbursementFields=common+'<section class="rfp-section"><div class="rfp-section-heading"><span>2</span><div><h2>Expense details</h2><p>Use this form only for expenses already paid personally by the employee.</p></div></div><div class="rfp-fields"><label class="rfp-field"><span>Expense Date <b>*</b></span><input type="date" name="expenseDate" required></label><label class="rfp-field"><span>Expense Category <b>*</b></span><select name="expenseCategory" required><option value="">Select category</option><option>Transportation</option><option>Meals</option><option>Supplies</option><option>Repairs and Maintenance</option><option>Communication</option><option>Others</option></select></label><label class="rfp-field"><span>Claimant / Payee</span><input name="payee" placeholder="Defaults to your account name"></label><label class="rfp-field"><span>Amount (PHP) <b>*</b></span><input type="number" name="amount" min="0.01" step="0.01" required placeholder="0.00"></label><label class="rfp-field"><span>Project / Class</span><input name="projectClass" placeholder="Optional project or class"></label><label class="rfp-field"><span>Sales Order Number</span><input name="salesOrder" placeholder="Optional SO reference"></label><label class="rfp-field rfp-field-wide"><span>Business Purpose / Explanation <b>*</b></span><textarea name="purpose" required rows="4" placeholder="Explain what was purchased or paid, and why it was necessary for company business."></textarea></label></div></section>'+docs;
  const cashAdvanceFields=common+'<section class="rfp-section"><div class="rfp-section-heading"><span>2</span><div><h2>Cash advance details</h2><p>For approved company activities or operating expenses that require funds before spending.</p></div></div><div class="rfp-fields"><label class="rfp-field"><span>Activity / Project <b>*</b></span><input name="projectClass" required placeholder="Project, activity or cost class"></label><label class="rfp-field"><span>Request Classification <b>*</b></span><select name="requestType" required><option value="">Select classification</option><option>Regular</option><option>Emergency</option></select></label><label class="rfp-field"><span>Amount Requested (PHP) <b>*</b></span><input type="number" name="amount" min="0.01" step="0.01" required placeholder="0.00"></label><label class="rfp-field"><span>Expected Liquidation Date <b>*</b></span><input type="date" name="dateNeeded" required></label><label class="rfp-field rfp-field-wide"><span>Purpose / Activity Details <b>*</b></span><textarea name="purpose" required rows="4" placeholder="Explain the activity, intended use of funds and why an advance is needed."></textarea></label><input type="hidden" name="payee" value=""></div></section>'+docs;
  const paymentFields=common+'<section class="rfp-section"><div class="rfp-section-heading"><span>2</span><div><h2>Supplier & payment details</h2><p>For direct company payments to a supplier, contractor or service provider.</p></div></div><div class="rfp-fields"><label class="rfp-field"><span>Supplier / Payee <b>*</b></span><input name="payee" required placeholder="Registered supplier or service provider"></label><label class="rfp-field"><span>Supplier TIN</span><input name="supplierTin" placeholder="Supplier TIN (if applicable)"></label><label class="rfp-field"><span>Nature of Payment <b>*</b></span><select name="paymentNature" required><option value="">Select nature</option><option>Materials / Supplies</option><option>Subcontractor</option><option>Professional / Technical Services</option><option>Transportation / Delivery</option><option>Utilities</option><option>Repairs and Maintenance</option><option>Rent / Lease</option><option>Other Services</option></select></label><label class="rfp-field"><span>Invoice / Billing No.</span><input name="invoiceBillingNo" placeholder="Invoice or billing statement number"></label><label class="rfp-field"><span>PO / Contract Reference</span><input name="poContractReference" placeholder="Optional PO or contract number"></label><label class="rfp-field"><span>Amount (PHP) <b>*</b></span><input type="number" name="amount" min="0.01" step="0.01" required placeholder="0.00"></label><label class="rfp-field"><span>Date Needed <b>*</b></span><input type="date" name="dateNeeded" required></label><label class="rfp-field"><span>Urgency <b>*</b></span><select name="urgency" required><option value="">Select urgency</option><option>Regular</option><option>Urgent</option><option>Emergency</option></select></label><label class="rfp-field"><span>Project / Class</span><input name="projectClass" placeholder="Optional project or cost class"></label><label class="rfp-field"><span>Sales Order Number</span><input name="salesOrder" placeholder="Optional SO reference"></label><label class="rfp-field"><span>Client Name</span><input name="clientName" placeholder="Optional client name"></label><label class="rfp-field rfp-field-wide"><span>Purpose / Payment Description <b>*</b></span><textarea name="purpose" required rows="4" placeholder="Describe the service, goods or obligation the company needs to pay."></textarea></label></div></section>'+docs;
  addCard("Reimbursement","Claim repayment for an expense you already paid using your own money.","EMPLOYEE EXPENSE CLAIM","reimbursementRequest","↗");
  addCard("Request for Payment","Request direct company payment to a supplier, contractor or service provider.","SUPPLIER / SERVICE PAYMENT","requestForPayment","₱");
  createPage("reimbursementRequest","Reimbursement","Submit a claim for eligible company expenses you personally paid.",reimbursementFields,"requestCenterSubmitReimbursement");
  createPage("requestForPayment","Request for Payment","Request the company to pay a supplier, contractor or service provider directly.",paymentFields,"requestCenterSubmitPaymentRequest");
  addCard("Cash Advance","Request funds in advance for an approved company activity or operating expense.","ADVANCE FUND REQUEST","cashAdvanceForm","₱");
  createPage("cashAdvanceForm","Cash Advance","Request funds before carrying out an approved company activity or expense.",cashAdvanceFields,"requestCenterSubmitRfp");
 });
})();
