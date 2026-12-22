/* =========================================================
   HR MODULE — FRONTEND PREVIEW ONLY
   No Apps Script calls, database writes, or persistent records.
   Remove this file and css/hr-preview.css plus the two index.html
   references to uninstall the preview.
========================================================= */
(function () {
  "use strict";
  const MENU_ITEMS = [
    ["hrOverview","HR Overview","▦"],
    ["hrEmployeeDirectory","Employee Directory","♙"],
    ["hrAddEmployee","Add New Employee","＋"],
    ["hrEmployeeInformation","Employee Information","◎"],
    ["hrEmploymentRecords","Employment Records","▤"],
    ["hrDepartments","Departments & Positions","⌂"],
    ["hrAttendance","Attendance & Timekeeping","◷"],
    ["hrLeave","Leave Management","▣"],
    ["hrOvertime","Overtime Management","◴"],
    ["hrScheduling","Employee Scheduling","▦"],
    ["hrPerformance","Performance Management","↗"],
    ["hrPayroll","Payroll Management","₱"],
    ["hrTraining","Training & Development","◇"],
    ["hrRecruitment","Recruitment & Onboarding","♧"],
    ["hrReports","HR Reports","▥"],
    ["hrSettings","HR Settings","⚙"]
  ];
  const META = {
    hrOverview:["HR OVERVIEW","Workforce snapshot and HR activity at a glance."],
    hrEmployeeDirectory:["EMPLOYEE DIRECTORY","Browse the employee directory. Sample records only."],
    hrAddEmployee:["ADD NEW EMPLOYEE","Preview the employee information form. Nothing is saved."],
    hrEmployeeInformation:["EMPLOYEE INFORMATION","View a sample employee profile layout."],
    hrEmploymentRecords:["EMPLOYMENT RECORDS","Employment status, history, and document checklist."],
    hrDepartments:["DEPARTMENTS & POSITIONS","Preview organizational structure and position setup."],
    hrAttendance:["ATTENDANCE & TIMEKEEPING","Daily attendance, time logs, lateness, and absences."],
    hrLeave:["LEAVE MANAGEMENT","Leave requests, approvals, balances, and history."],
    hrOvertime:["OVERTIME MANAGEMENT","Overtime requests and approval monitoring."],
    hrScheduling:["EMPLOYEE SCHEDULING","Work shifts and department schedules."],
    hrPerformance:["PERFORMANCE MANAGEMENT","Evaluation cycles, goals, and performance summaries."],
    hrPayroll:["PAYROLL MANAGEMENT","Payroll workflow and payslip preview. No salary records are stored."],
    hrTraining:["TRAINING & DEVELOPMENT","Training programs, attendance, and certifications."],
    hrRecruitment:["RECRUITMENT & ONBOARDING","Applicant pipeline and onboarding checklist."],
    hrReports:["HR REPORTS","Preview report categories and export controls."],
    hrSettings:["HR SETTINGS","Configure HR policies and approval workflow (preview only)."]
  };
  const demoEmployees = [
    ["EMP-0001","Alex Morgan","Administration","HR Manager","Regular"],
    ["EMP-0002","Jamie Reyes","Production","Production Staff","Regular"],
    ["EMP-0003","Taylor Cruz","Logistics","Logistics Associate","Probationary"],
    ["EMP-0004","Casey Santos","Finance","Finance Associate","Regular"]
  ];
  function esc(v){return String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
  function table(headers, rows){return '<div class="hr-preview-table-wrap"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';}
  function status(s,kind){return '<span class="hr-preview-status '+(kind||"")+'">'+esc(s)+'</span>';}
  function stat(label,value,note){return '<div class="hr-preview-stat"><span>'+label+'</span><strong>'+value+'</strong><small>'+note+'</small></div>';}
  function field(label,placeholder,type){return '<div class="hr-preview-field"><label>'+label+'</label><input type="'+(type||"text")+'" placeholder="'+esc(placeholder||"")+'"></div>';}
  function panel(title,body){return '<section class="hr-preview-panel"><h2>'+title+'</h2>'+body+'</section>';}
  function overview(){return '<div class="hr-preview-grid">'+stat("TOTAL EMPLOYEES","128","Sample preview figure")+stat("PRESENT TODAY","112","Illustrative attendance")+stat("ON LEAVE","6","Illustrative count")+stat("PENDING REQUESTS","9","For workflow preview")+'</div>'+panel("HR QUICK ACCESS",'<div class="hr-preview-links"><div class="hr-preview-link"><strong>Employee Records</strong><span>Directory, employee profile, employment details.</span></div><div class="hr-preview-link"><strong>Time & Attendance</strong><span>Time logs, absences, late and undertime.</span></div><div class="hr-preview-link"><strong>People Operations</strong><span>Leave, overtime, scheduling and evaluation.</span></div></div>')+panel("RECENT HR ACTIVITY",table(["Activity","Reference","Status"],[["Leave application","LV-2026-001",status("For review","pending")],["Overtime request","OT-2026-004",status("Pending","pending")],["Employee profile update","EMP-0002",status("Preview only","draft")]]));}
  function content(id){
    if(id==="hrOverview") return overview();
    if(id==="hrEmployeeDirectory") return panel("EMPLOYEE DIRECTORY",'<div class="hr-preview-actions"><button class="hr-preview-btn" data-hr-goto="hrAddEmployee">＋ Add Employee</button><button class="hr-preview-btn" data-hr-notice>Export Preview</button></div>'+table(["Employee ID","Employee Name","Department","Position","Employment Status"],demoEmployees.map(r=>r.map(esc))));
    if(id==="hrAddEmployee") return panel("EMPLOYEE PROFILE FORM",'<div class="hr-preview-fields">'+field("First Name","Enter first name")+field("Last Name","Enter last name")+field("Employee ID","Auto-generated in live module")+field("Work Email","name@company.com","email")+field("Department","Select department")+field("Position","Select position")+field("Date Hired","","date")+field("Employment Type","Regular / Probationary")+'</div><div class="hr-preview-actions"><button class="hr-preview-btn" data-hr-notice>Preview Form</button><button class="hr-preview-btn" data-hr-goto="hrEmployeeDirectory">Back to Directory</button></div>');
    if(id==="hrEmployeeInformation") return panel("SAMPLE EMPLOYEE PROFILE",'<div class="hr-preview-grid">'+stat("EMPLOYEE ID","EMP-0001","Sample record")+stat("DEPARTMENT","Admin","Sample record")+stat("POSITION","HR Manager","Sample record")+stat("STATUS","Regular","Sample record")+'</div>'+table(["Profile Section","Preview Fields"],[["Personal Information","Name, contact, address"],["Employment Information","Date hired, department, position"],["Emergency Contact","Contact person and number"],["Documents","Contracts, IDs, certificates"]]));
    if(id==="hrEmploymentRecords") return panel("EMPLOYMENT HISTORY",table(["Employee","Date Hired","Employment Type","Status"],[["Alex Morgan","2022-03-14","Regular",status("Active")],["Jamie Reyes","2024-06-03","Regular",status("Active")],["Taylor Cruz","2026-09-01","Probationary",status("Probationary","pending")]]))+panel("DOCUMENT CHECKLIST",'<div class="hr-preview-empty">Employment contracts, employee files, and document expiry tracking will appear here after backend integration.</div>');
    if(id==="hrDepartments") return panel("ORGANIZATION STRUCTURE",table(["Department","Department Head","Positions","Status"],[["Administration","To be assigned","5",status("Active")],["Sales","To be assigned","8",status("Active")],["Production","To be assigned","42",status("Active")],["Logistics","To be assigned","16",status("Active")],["Finance","To be assigned","9",status("Active")]]));
    if(id==="hrAttendance") return panel("DAILY ATTENDANCE",'<div class="hr-preview-grid">'+stat("PRESENT","112","Sample only")+stat("LATE","8","Sample only")+stat("ABSENT","2","Sample only")+stat("ON LEAVE","6","Sample only")+'</div>'+table(["Employee","Time In","Time Out","Attendance"],[["Alex Morgan","08:02 AM","05:05 PM",status("Present")],["Jamie Reyes","08:24 AM","—",status("Late","pending")],["Taylor Cruz","—","—",status("Absent","draft")]]));
    if(id==="hrLeave") return panel("LEAVE REQUESTS",table(["Request ID","Employee","Leave Type","Dates","Status"],[["LV-2026-001","Jamie Reyes","Vacation","Dec 23–24",status("Pending","pending")],["LV-2026-002","Alex Morgan","Sick","Dec 18",status("Approved")],["LV-2026-003","Taylor Cruz","Emergency","Dec 20",status("For review","pending")]]));
    if(id==="hrOvertime") return panel("OVERTIME REQUESTS",table(["OT Reference","Employee","Date","Hours","Status"],[["OT-2026-004","Jamie Reyes","Dec 22","2.0",status("Pending","pending")],["OT-2026-003","Taylor Cruz","Dec 19","3.0",status("Approved")]]));
    if(id==="hrScheduling") return panel("WORK SCHEDULE",table(["Employee","Department","Shift","Work Days"],[["Alex Morgan","Administration","08:00 AM–05:00 PM","Mon–Fri"],["Jamie Reyes","Production","07:00 AM–04:00 PM","Mon–Sat"],["Taylor Cruz","Logistics","08:00 AM–05:00 PM","Mon–Fri"]]));
    if(id==="hrPerformance") return panel("PERFORMANCE CYCLE",'<div class="hr-preview-grid">'+stat("ACTIVE CYCLE","2026 H2","Illustrative period")+stat("FOR EVALUATION","24","Sample count")+stat("COMPLETED","18","Sample count")+stat("PENDING","6","Sample count")+'</div>'+table(["Employee","Department","Evaluation","Status"],[["Alex Morgan","Administration","2026 H2",status("Completed")],["Jamie Reyes","Production","2026 H2",status("Pending","pending")]]));
    if(id==="hrPayroll") return panel("PAYROLL WORKFLOW",'<div class="hr-preview-banner"><div><strong>Confidential module preview</strong>No actual salary, bank, deduction, or payroll data is connected or displayed.</div></div>'+table(["Payroll Step","Description","Status"],[["Payroll period","Set cutoff and pay date",status("Not configured","draft")],["Timekeeping review","Validate attendance and overtime",status("Pending","pending")],["Payroll computation","Basic pay, allowances and deductions",status("Not connected","draft")],["Payslip release","Authorized employee access only",status("Not connected","draft")]]));
    if(id==="hrTraining") return panel("TRAINING PROGRAMS",table(["Program","Schedule","Participants","Status"],[["Workplace Safety Orientation","To be scheduled","—",status("Draft","draft")],["Leadership Development","To be scheduled","—",status("Planning","pending")],["Skills Certification","To be scheduled","—",status("Planning","pending")]]));
    if(id==="hrRecruitment") return panel("RECRUITMENT PIPELINE",table(["Applicant","Position","Stage","Status"],[["Sample Applicant A","Production Staff","Initial Screening",status("For review","pending")],["Sample Applicant B","Logistics Associate","Interview",status("Scheduled")]]));
    if(id==="hrReports") return panel("AVAILABLE HR REPORTS",'<div class="hr-preview-links">'+["Employee Masterlist","Daily Attendance Summary","Leave Utilization","Overtime Summary","Headcount by Department","Training & Certification"].map(x=>'<div class="hr-preview-link"><strong>'+x+'</strong><span>Report layout preview. Data source not connected.</span></div>').join("")+'</div>');
    return panel("HR CONFIGURATION",'<div class="hr-preview-links">'+["Departments & positions","Leave types and credit rules","Shift and work calendar","Approval routing","HR access permissions","Audit and retention policy"].map(x=>'<div class="hr-preview-link"><strong>'+x+'</strong><span>Configuration screen preview only.</span></div>').join("")+'</div>');
  }
  function openPage(id,button){
    if(typeof window.showPage==="function") window.showPage(id,button);
    else {document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));const target=document.getElementById(id);if(target)target.classList.add("active");}
  }
  function init(){
    const menu=document.querySelector(".sidebar .menu"), contentHost=document.querySelector(".content");
    if(!menu||!contentHost||document.getElementById("hrOverview")) return;
    MENU_ITEMS.forEach(([id,label,icon])=>{
      const page=document.createElement("div");page.id=id;page.className="page";
      page.innerHTML='<div class="hr-preview"><div class="hr-preview-head"><div><div class="hr-preview-kicker">HUMAN RESOURCES</div><h1>'+esc(META[id][0])+'</h1><p>'+esc(META[id][1])+'</p></div><span class="hr-preview-tag">FRONTEND PREVIEW</span></div><div class="hr-preview-banner"><div><strong>Preview mode only</strong>Sample information and interface interactions. No Apps Script, database, or live employee records are connected.</div></div>'+content(id)+'</div>';
      contentHost.appendChild(page);
    });
    const group=document.createElement("section");group.className="nav-group";group.dataset.navGroup="hr";
    const toggle=document.createElement("button");toggle.type="button";toggle.className="nav-group-toggle";toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-controls","nav-items-hr");toggle.title="Human Resources";
    toggle.innerHTML='<span class="nav-group-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M17 11h6"/></svg></span><span class="nav-group-label">Human Resources</span><span class="nav-group-chevron"><svg viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg></span>';
    const items=document.createElement("div");items.className="nav-group-items";items.id="nav-items-hr";items.hidden=true;
    MENU_ITEMS.forEach(([id,label,icon])=>{
      const b=document.createElement("button");b.type="button";b.className="menu-btn nav-group-item";b.dataset.navPage=id;b.title=label;b.setAttribute("aria-label",label);
      b.innerHTML='<span class="sidebar-item-icon">'+esc(icon)+'</span><span class="sidebar-item-label">'+esc(label)+'</span>';
      b.addEventListener("click",()=>openPage(id,b));items.appendChild(b);
    });
    toggle.addEventListener("click",()=>{
      const opening=items.hidden;
      menu.querySelectorAll(".nav-group").forEach(g=>{g.classList.remove("is-open");const i=g.querySelector(".nav-group-items"),t=g.querySelector(".nav-group-toggle");if(i)i.hidden=true;if(t)t.setAttribute("aria-expanded","false");});
      items.hidden=!opening;group.classList.toggle("is-open",opening);toggle.setAttribute("aria-expanded",String(opening));
      try{if(opening)localStorage.setItem("logitechSidebarOpenGroup","hr");}catch(e){}
    });
    group.append(toggle,items);
    const reports=Array.from(menu.querySelectorAll(".menu-btn")).find(b=>(b.getAttribute("onclick")||"").includes("showPage('reports'"));
    if(reports)menu.insertBefore(group,reports);else menu.appendChild(group);
    document.addEventListener("click",event=>{
      const btn=event.target.closest("[data-hr-goto],[data-hr-notice]");if(!btn)return;
      if(btn.dataset.hrGoto){const target=items.querySelector('[data-nav-page="'+btn.dataset.hrGoto+'"]');if(target)target.click();}
      else window.alert("Preview only: this action will be connected after the HR workflow is approved. No data was saved.");
    });
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();