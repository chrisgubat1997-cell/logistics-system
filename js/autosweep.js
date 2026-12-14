(function(){
'use strict';
const money=n=>(n<0?'-':'')+'₱'+Math.abs(n).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
// Parentheses in the SOA always mean a negative amount, e.g. (257.00) => -257.00.\nconst parseSignedAmount=s=>{const raw=String(s??'').trim(),negative=/^\\s*\\(.*\\)\\s*$/.test(raw);const n=Number(raw.replace(/[(),\\s]/g,''));return Number.isFinite(n)?(negative?-Math.abs(n):n):null;};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let extractedSOA=null;
function companyFromName(name){
 const n=(name||'').toUpperCase();
 if(n.includes('GREENLIGHT')||n.includes('GPI'))return 'GREENLIGHT';
 if(n.includes('GREENMETAL')||n.includes('GEMCOR'))return 'GEMCOR';
 return '';
}
function getMappings(){
 const map={};
 document.querySelectorAll('#as-vehicles tbody tr').forEach(tr=>{
  const cells=tr.querySelectorAll('td');if(cells.length<4)return;
  const plate=cells[0].textContent.trim(),tag=cells[1].textContent.trim().replace(/\s/g,''),company=cells[2].textContent.trim().toUpperCase();
  if(/^\d{6,}$/.test(tag)&&plate&&tag!=='—')map[tag]={plate,company};
 });
 return map;
}
function groupItems(items){
 const groups=[];
 items.filter(i=>i.str&&i.str.trim()).sort((a,b)=>b.transform[5]-a.transform[5]||a.transform[4]-b.transform[4]).forEach(item=>{
  const y=item.transform[5];let g=groups.find(x=>Math.abs(x.y-y)<2.2);
  if(!g){g={y,items:[]};groups.push(g);}g.items.push(item);
 });
 return groups.sort((a,b)=>b.y-a.y).map(g=>g.items.sort((a,b)=>a.transform[4]-b.transform[4]).map(i=>i.str).join(' ').replace(/\s+/g,' ').trim());
}
function valueAfter(text,label){
 const re=new RegExp(label+'\\s*:\\s*(?:Php\\s*)?([\\d,]+\\.\\d{2})','i');const m=text.match(re);return m?Number(m[1].replace(/,/g,'')):null;
}
function parseSOAText(lines){
 const text=lines.join('\n');
 const period=text.match(/Period\s*:\s*(\d{2}\/\d{2}\/\d{4})\s*-\s*(\d{2}\/\d{2}\/\d{4})/i);
 const tag=text.match(/Tag\s*Number\s*:\s*(\d{5,})/i);
 const account=text.match(/Account\s*Name\s*:\s*([^\n]+)/i);
 const accountNo=text.match(/Account\s*Number\s*:\s*(\d+)/i);
 const mappings=getMappings(),company=companyFromName(account?.[1]||'');
 const match=tag?mappings[tag[1]]:null;
 const transactions=[];let ref='',section='';
 for(const line of lines){
  if(/\bUsage\b/i.test(line)&&!/Total Usage/i.test(line))section='usage';
  if(/\bAdjustments\b/i.test(line))section='adjustments';
  if(/\bReplenishment\b/i.test(line))section='replenishment';
  const rm=line.match(/Ref\s*No\.?\s*:\s*(\d+)/i);if(rm){ref=rm[1];section='usage';continue;}
  if(section==='usage'){
   const dm=line.match(/(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2}:\d{2})/);
   const am=line.match(/([\d,]+\.\d{2})\s*$/);
   if(dm&&am&&!/^Total\s*:/i.test(line)&&!/Grand Total Usage/i.test(line)){
    const amount=-Math.abs(parseSignedAmount(am[1])??0);const details=line.slice(dm.index+dm[0].length,line.lastIndexOf(am[0])).trim();
    transactions.push({date:dm[1],time:dm[2],reference:ref,type:'Toll Usage',details:details||'Toll transaction',amount:-amount,assignment:'',sourceLine:line});
   }
  }
  if(section==='adjustments'){
   const m=line.match(/(\d{6,})\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2}:\d{2})\s+(CREDIT OTHER|DEBIT OTHER)\s+\(?([\d,]+\.\d{2})\)?/i);
   if(m){const debit=m[4].toUpperCase().startsWith('DEBIT');transactions.push({date:m[2],time:m[3],reference:m[1],type:debit?'Debit Adjustment':'Credit Adjustment',details:m[4].toUpperCase(),amount:parseSignedAmount(m[5])??(debit?-Number(m[5].replace(/,/g,'')):Number(m[5].replace(/,/g,''))),assignment:'',sourceLine:line});}
  }
  if(section==='replenishment'){
   const m=line.match(/(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2}:\d{2})\s+(AR\w+)\s+(.+?)\s+(CASH|CREDIT CARD|ONLINE|GCASH)\s+([\d,]+\.\d{2})\s*$/i);
   if(m){transactions.push({date:m[1],time:m[2],reference:m[3],type:'Replenishment',details:(m[4]+' '+m[5]).trim(),amount:parseSignedAmount(m[6])??Number(m[6].replace(/,/g,'')),assignment:'',sourceLine:line});}
  }
 }
 const totalUsage=valueAfter(text,'Total Usage')??valueAfter(text,'Grand Total Usage');
 const totalLoad=valueAfter(text,'Total Load/Top-up')??valueAfter(text,'Total Replenishment');
 const totalAdjustment=valueAfter(text,'Total Adjustment');
 return {period:period?period[1]+' - '+period[2]:'',tag:tag?.[1]||'',accountName:account?.[1]?.trim()||'',accountNumber:accountNo?.[1]||'',company,vehicle:match&&(!company||match.company===company)?match:null,previousBalance:valueAfter(text,'Last Statement Balance'),totalLoad,totalUsage,totalAdjustment,endingBalance:valueAfter(text,'Balance this Statement'),transactions,rawText:text};
}
async function readPDF(file){
 if(!window.pdfjsLib)await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js','data-pdfjs-autosweep');
 if(!window.pdfjsLib)throw new Error('PDF reader library could not be loaded.');
 pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
 const data=new Uint8Array(await file.arrayBuffer()),pdf=await pdfjsLib.getDocument({data}).promise,lines=[];
 for(let p=1;p<=pdf.numPages;p++){const page=await pdf.getPage(p),content=await page.getTextContent();lines.push(...groupItems(content.items));}
 return parseSOAText(lines);
}
function updateReviewState(){
 const rows=[...document.querySelectorAll('#asReviewRows tr')],assigned=rows.filter(r=>r.querySelector('select')?.value).length,total=rows.length,button=document.getElementById('asConfirmReview');
 const status=document.getElementById('asAssignmentStatus');if(status)status.textContent=assigned+' of '+total+' transactions assigned.';
 if(button)button.disabled=!total||assigned!==total||!extractedSOA?.vehicle||!extractedSOA?.period;
}
function renderReview(data){
 const companyEl=document.getElementById('asDetectedCompany'),periodEl=document.getElementById('asDetectedPeriod'),tagEl=document.getElementById('asDetectedTag'),vehicleEl=document.getElementById('asDetectedVehicle'),balanceEl=document.getElementById('asDetectedBalance');
 companyEl.textContent=data.company||data.accountName||'Not detected';periodEl.textContent=data.period||'Not detected';tagEl.textContent=data.tag||'Not detected';vehicleEl.textContent=data.vehicle?data.vehicle.plate:'No matching vehicle — map this Tag Number first';balanceEl.textContent=data.endingBalance==null?'Not detected':money(data.endingBalance);
 document.getElementById('asReviewCount').textContent=data.transactions.length+' transactions';
 document.getElementById('asSummaryGrid').innerHTML=[['Account Number',data.accountNumber||'—'],['Previous Balance',data.previousBalance==null?'—':money(data.previousBalance)],['Total Load / Top-up',data.totalLoad==null?'—':money(data.totalLoad)],['Total Usage',data.totalUsage==null?'—':money(data.totalUsage)],['Total Adjustment',data.totalAdjustment==null?'—':money(data.totalAdjustment)],['Balance This Statement',data.endingBalance==null?'—':money(data.endingBalance)]].map(x=>'<div><small>'+esc(x[0])+'</small><b>'+esc(x[1])+'</b></div>').join('');
 const warning=document.getElementById('asReviewWarning'),warnings=[];if(!data.period)warnings.push('Statement period was not detected. Check the PDF text or upload a clearer original PDF.');if(!data.tag)warnings.push('Autosweep Tag Number was not detected.');if(!data.vehicle)warnings.push('No vehicle mapping matched Tag Number '+(data.tag||'(missing)')+'. Add or correct this Tag Number in Vehicle Management before confirming.');if(!data.transactions.length)warnings.push('No transaction rows were extracted. Please check the PDF; scanned/image-only PDFs may need OCR support.');if(data.totalUsage!=null){const parsed=Math.abs(data.transactions.filter(t=>t.type==='Toll Usage').reduce((n,t)=>n+t.amount,0));if(Math.abs(parsed-data.totalUsage)>0.01)warnings.push('Extracted toll rows total '+money(parsed)+' but the SOA reports '+money(data.totalUsage)+'. Review the extracted rows.');}
 warning.hidden=!warnings.length;warning.innerHTML=warnings.map(x=>'• '+esc(x)).join('<br>');
 document.getElementById('asReviewRows').innerHTML=data.transactions.map((t,i)=>'<tr><td>'+esc(t.date+' '+t.time)+'</td><td>'+esc(t.reference)+'</td><td>'+esc(t.type)+'</td><td>'+esc(t.details)+'</td><td class="'+(t.amount<0?'negative':'positive')+'">'+money(t.amount)+'</td><td><select data-as-assignment="'+i+'"><option value="">Select associate</option><option value="ASSOCIATE_1">Associate 1</option><option value="ASSOCIATE_2">Associate 2</option><option value="SHARED">Shared (50/50)</option></select></td></tr>').join('');
 document.querySelectorAll('[data-as-assignment]').forEach(sel=>sel.addEventListener('change',()=>{data.transactions[Number(sel.dataset.asAssignment)].assignment=sel.value;updateReviewState();}));
 const card=document.getElementById('asReviewCard');card.hidden=false;document.getElementById('asSaveNotice').hidden=true;updateReviewState();
}
window.initializeAutosweep=function(){
 const root=document.querySelector('.autosweep-page');if(!root||root.dataset.ready)return;root.dataset.ready='1';
 const label=document.getElementById('activeCompanyLabel')?.textContent?.trim()||'GEMCOR';document.getElementById('asCompany').textContent=label;
 root.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{root.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));root.querySelectorAll('.as-view').forEach(v=>v.classList.toggle('active',v.id==='as-'+b.dataset.tab));}));
 const fileInput=document.getElementById('asSoaFile');
 fileInput?.addEventListener('change',e=>{const f=e.target.files?.[0];document.getElementById('asFileName').textContent=f?f.name:'No file selected';document.getElementById('asUploadMsg').textContent=f?'PDF selected. Click Read SOA to extract and review its contents.':'Select an Autosweep SOA PDF.';document.getElementById('asReviewCard').hidden=true;extractedSOA=null;});
 document.getElementById('asReview')?.addEventListener('click',async()=>{
  const f=fileInput?.files?.[0],msg=document.getElementById('asUploadMsg');if(!f){msg.textContent='Please select an SOA PDF first.';return;}if(f.type!=='application/pdf'&&!f.name.toLowerCase().endsWith('.pdf')){msg.textContent='Please upload a PDF file.';return;}
  const btn=document.getElementById('asReview');btn.disabled=true;btn.textContent='Reading PDF…';msg.textContent='Extracting statement details and transactions. Please wait…';
  try{extractedSOA=await readPDF(f);renderReview(extractedSOA);msg.textContent='PDF reading complete. Review all extracted details and assignments below.';}
  catch(err){console.error('Autosweep PDF extraction failed',err);msg.textContent='Unable to read this PDF: '+err.message;}
  finally{btn.disabled=false;btn.textContent='Read SOA & Detect Vehicle';}
 });
 document.getElementById('asConfirmReview')?.addEventListener('click',async()=>{
  if(!extractedSOA)return;
  const notice=document.getElementById('asSaveNotice'),button=document.getElementById('asConfirmReview');
  const dates=(extractedSOA.period||'').split(' - ');
  if(dates.length!==2||extractedSOA.endingBalance==null){notice.hidden=false;notice.textContent='Cannot save: SOA period or ending balance is missing.';return;}
  const account=(()=>{try{return JSON.parse(localStorage.getItem('logitechUser')||'{}')}catch(e){return {}}})();
  const payload={company:extractedSOA.company==='GEMCOR'?'GREENMETAL':extractedSOA.company,accountName:extractedSOA.accountName,accountNumber:extractedSOA.accountNumber,tagNumber:extractedSOA.tag,periodStart:dates[0],periodEnd:dates[1],previousBalance:extractedSOA.previousBalance??0,totalLoad:extractedSOA.totalLoad??0,totalUsage:extractedSOA.totalUsage??0,totalAdjustment:extractedSOA.totalAdjustment??0,endingBalance:extractedSOA.endingBalance,transactions:extractedSOA.transactions.map(t=>({date:t.date,time:t.time,reference:t.reference,type:t.type,details:t.details,amount:t.amount,assignment:t.assignment}))};
  button.disabled=true;button.textContent='Saving values…';notice.hidden=false;notice.textContent='Sending extracted values only. Original PDF is not included.';
  try{
   const response=await fetch('https://script.google.com/macros/s/AKfycbyC7CzJL5zRf607d9q_ru93UeAoeeZqkBZMDpKo-XQzKBrS6KKXRFQYMY7c8O9o9lrX/exec',{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action:'autosweepSaveSOA',data:Object.assign({},payload,{sessionToken:account.sessionToken||account.session_token||account.token||''})})});
   const result=JSON.parse(await response.text());if(!response.ok||result.success!==true)throw new Error(result.message||result.error||'Autosweep save failed.');
   notice.textContent='Saved successfully. '+result.transactionCount+' extracted transactions recorded for '+result.plateNumber+'. Original PDF was not stored.';
   document.getElementById('asUploadMsg').textContent='Autosweep SOA saved to database.';
   window.dispatchEvent(new CustomEvent('logistech:autosweep-saved',{detail:result}));
  }catch(error){notice.textContent='Save failed: '+error.message+' Ensure the Autosweep Apps Script dispatcher is installed and deployed.';}
  finally{button.disabled=false;button.textContent='Confirm & Save';}
 });
};
})();