(function () {
  'use strict';

  const API_URL = 'https://script.google.com/macros/s/AKfycbyC7CzJL5zRf607d9q_ru93UeAoeeZqkBZMDpKo-XQzKBrS6KKXRFQYMY7c8O9o9lrX/exec';
  const money = n => {
    const value = Number(n) || 0;
    return (value < 0 ? '-₱' : '₱') + Math.abs(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const parseSignedAmount = value => {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    const negative = /^\s*\(/.test(raw) || /^\s*-/.test(raw);
    const normalized = raw.replace(/^(?:PHP|Php)\s*/i, '').replace(/[₱,\s()]/g, '').replace(/^[-+]/, '');
    const number = Number(normalized);
    if (!Number.isFinite(number)) return null;
    return negative ? -Math.abs(number) : Math.abs(number);
  };

  let extractedSOA = null;
  let autosweepData = { vehicles: [], soas: [], transactions: [] };

  function getAccount() {
    try {
      const stored = JSON.parse(localStorage.getItem('logitechUser') || '{}');
      return stored.account || stored.user || stored;
    } catch (error) {
      return {};
    }
  }

  function getSessionToken() {
    const account = getAccount();
    return String(account.sessionToken || account.session_token || account.token || '').trim();
  }

  function getRole() {
    const account = getAccount();
    return String(account.role || account.ROLE || account.accountType || account.account_type || '').trim().toUpperCase();
  }

  async function callAutosweep(action, data) {
    const token = getSessionToken();
    if (!token) throw new Error('Your login session is missing. Please log out and log in again.');
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: action,
        data: Object.assign({}, data || {}, { sessionToken: token })
      })
    });
    const body = await response.text();
    let result;
    try {
      result = JSON.parse(body);
    } catch (error) {
      throw new Error('The Apps Script returned an unreadable response. Check the Web App deployment.');
    }
    if (!response.ok || !result || result.success !== true) {
      throw new Error((result && (result.message || result.error)) || 'Autosweep request failed.');
    }
    return result;
  }

  function canonicalCompany(value) {
    const company = String(value || '').trim().toUpperCase();
    if (company === 'GEMCOR' || company === 'GREENMETAL' || company.includes('GREENMETAL')) return 'GREENMETAL';
    if (company === 'GPI' || company === 'GREENLIGHT' || company.includes('GREENLIGHT')) return 'GREENLIGHT';
    return company;
  }

  function companyFromName(name) {
    return canonicalCompany(name);
  }

  function companyLabel(value) {
    const company = canonicalCompany(value);
    if (company === 'GREENMETAL') return 'GEMCOR';
    if (company === 'GREENLIGHT') return 'GPI';
    return company || 'UNASSIGNED';
  }

  function getMappings() {
    const map = {};
    // Use the live vehicle records returned by autosweepGetData, not rendered table rows.
    // This avoids a timing/DOM dependency when the PDF is parsed.
    (autosweepData.vehicles || []).forEach(vehicle => {
      const tag = String(vehicle.tagNumber || '').replace(/\s/g, '');
      const plate = String(vehicle.plateNumber || '').trim();
      const company = String(vehicle.company || '').trim();
      const status = String(vehicle.status || '').trim().toUpperCase();
      if (/^\d{5,}$/.test(tag) && plate && status === 'ACTIVE') {
        map[tag] = { plate: plate, company: company };
      }
    });
    return map;
  }

  function groupItems(items) {
    const groups = [];
    items.filter(item => item.str && item.str.trim())
      .sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])
      .forEach(item => {
        const y = item.transform[5];
        // Keep fragments on the same printed row together. The PDF uses a compact 9.35pt gap
        // between consecutive toll rows, so this tolerance will not merge adjacent transactions.
        let group = groups.find(entry => Math.abs(entry.y - y) < 4.5);
        if (!group) {
          group = { y: y, items: [] };
          groups.push(group);
        }
        group.items.push(item);
      });
    return groups.sort((a, b) => b.y - a.y).map(group =>
      group.items.sort((a, b) => a.transform[4] - b.transform[4])
        .map(item => item.str).join(' ').replace(/\s+/g, ' ').trim()
    );
  }

  function valueAfter(text, label) {
    const expression = new RegExp(label + '\\s*:\\s*(\\(?\\s*(?:Php|PHP|₱)?\\s*[\\d,]+\\.\\d{2}\\s*\\)?)', 'i');
    const match = text.match(expression);
    return match ? parseSignedAmount(match[1]) : null;
  }

  function parseSOAText(lines) {
    const text = lines.join('\n');
    const period = text.match(/Period\s*:\s*(\d{2}\/\d{2}\/\d{4})\s*-\s*(\d{2}\/\d{2}\/\d{4})/i);
    // PDF.js may split the Tag Number into separate text fragments or lines.
    // Accept spaces/hyphens between digits, then normalize to digits only.
    const tagMatch = text.match(/(?:Tag\s*Number|Tag\s*No\.?)\s*:?\s*((?:\d[\s-]*){5,})/i);
    const tagDigits = tagMatch ? tagMatch[1].replace(/\D/g, '').slice(0, 20) : '';
    const tag = tagDigits ? [tagDigits] : null;
    const account = text.match(/Account\s*Name\s*:\s*([^\n]+)/i);
    const accountNo = text.match(/Account\s*Number\s*:\s*(\d+)/i);
    const mappings = getMappings();
    // SOA account name may belong to the other company while the vehicle mapping
    // is intentionally shared. Match by Tag Number only; save under active DB company.
    const normalizedTag = tag ? String(tag[1]).replace(/\D/g, '') : '';
    const match = normalizedTag ? mappings[normalizedTag] : null;
    const vehicle = match || null;
    const transactions = [];
    let reference = '';
    let section = '';

    for (const line of lines) {
      if (/\bUsage\b/i.test(line) && !/Total Usage/i.test(line)) section = 'usage';
      if (/\bAdjustments\b/i.test(line)) section = 'adjustments';
      if (/\bReplenishment/i.test(line)) section = 'replenishment';

      const referenceMatch = line.match(/Ref\s*No\.?\s*:\s*(\d+)/i);
      if (referenceMatch) {
        reference = referenceMatch[1];
        section = 'usage';
        continue;
      }

      if (section === 'usage') {
        const dateMatch = line.match(/(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2}:\d{2})/);
        const amountMatch = line.match(/(\(?[\d,]+\.\d{2}\)?)\s*$/);
        if (dateMatch && amountMatch && !/^Total\s*:/i.test(line) && !/Grand Total Usage/i.test(line)) {
          const amount = -Math.abs(parseSignedAmount(amountMatch[1]) || 0);
          const details = line.slice(dateMatch.index + dateMatch[0].length, line.lastIndexOf(amountMatch[0])).trim();
          transactions.push({
            date: dateMatch[1], time: dateMatch[2], reference: reference,
            type: 'Toll Usage', details: details || 'Toll transaction',
            amount: amount, assignment: '', sourceLine: line
          });
        }
      }

      if (section === 'adjustments') {
        const adjustment = line.match(/(\d{6,})\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2}:\d{2})\s+(CREDIT OTHER|DEBIT OTHER)\s+(\(?[\d,]+\.\d{2}\)?)/i);
        if (adjustment) {
          const isDebit = adjustment[4].toUpperCase().startsWith('DEBIT');
          let amount = parseSignedAmount(adjustment[5]);
          if (amount == null) amount = Number(adjustment[5].replace(/[(),]/g, ''));
          if (isDebit && amount > 0) amount = -amount;
          transactions.push({
            date: adjustment[2], time: adjustment[3], reference: adjustment[1],
            type: isDebit ? 'Debit Adjustment' : 'Credit Adjustment',
            details: adjustment[4].toUpperCase(), amount: amount,
            assignment: '', sourceLine: line
          });
        }
      }

      if (section === 'replenishment') {
        const replenishment = line.match(/(\d{2}\/\d{2}\/\d{4})\s+(\d{1,2}:\d{2}:\d{2})\s+(AR\w+)\s+(.+?)\s+(GLOBE[_ ]GCASH|GCASH|CREDIT CARD|BANK TRANSFER|ONLINE|MAYA|CASH)\s+(\(?[\d,]+\.\d{2}\)?)\s*$/i);
        if (replenishment) {
          const amount = parseSignedAmount(replenishment[6]);
          transactions.push({
            date: replenishment[1], time: replenishment[2], reference: replenishment[3],
            type: 'Replenishment',
            details: (replenishment[4] + ' ' + replenishment[5]).trim(),
            amount: amount == null ? 0 : amount, assignment: '', sourceLine: line
          });
        }
      }
    }

    const totalUsageValue = valueAfter(text, 'Total Usage');
    const grandUsageValue = valueAfter(text, 'Grand Total Usage');
    const totalLoadValue = valueAfter(text, 'Total Load/Top-up') ?? valueAfter(text, 'Total Replenishment');
    const adjustmentValue = valueAfter(text, 'Total Adjustment');

    return {
      period: period ? period[1] + ' - ' + period[2] : '',
      tag: tagDigits,
      accountName: account ? account[1].trim() : '',
      accountNumber: accountNo ? accountNo[1] : '',
      vehicle: vehicle,
      previousBalance: valueAfter(text, 'Last Statement Balance'),
      totalLoad: totalLoadValue,
      totalUsage: totalUsageValue == null ? (grandUsageValue == null ? null : Math.abs(grandUsageValue)) : Math.abs(totalUsageValue),
      totalAdjustment: adjustmentValue,
      endingBalance: valueAfter(text, 'Balance this Statement'),
      transactions: transactions,
      rawText: text
    };
  }

  async function readPDF(file) {
    if (!window.pdfjsLib) await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'data-pdfjs-autosweep');
    if (!window.pdfjsLib) throw new Error('PDF reader library could not be loaded.');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await window.pdfjsLib.getDocument({ data: data }).promise;
    const lines = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      lines.push(...groupItems(content.items));
    }
    return parseSOAText(lines);
  }

  function formatDate(value) {
    const raw = String(value || '').trim();
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return match[2] + '/' + match[3] + '/' + match[1];
    return raw || '—';
  }

  function setMessage(id, message, isError) {
    const element = document.getElementById(id);
    if (!element) return;
    element.textContent = message || '';
    element.classList.toggle('negative', !!isError);
    element.classList.toggle('positive', !isError && !!message);
  }

  function renderOverview(data) {
    const vehicles = data.vehicles || [];
    const activeVehicles = vehicles.filter(vehicle => String(vehicle.status).toUpperCase() === 'ACTIVE');
    const totalActual = activeVehicles.reduce((sum, vehicle) => sum + (Number(vehicle.actualBalance) || 0), 0);
    const totalA1 = activeVehicles.reduce((sum, vehicle) => sum + (Number(vehicle.associate1Net) || 0), 0);
    const totalA2 = activeVehicles.reduce((sum, vehicle) => sum + (Number(vehicle.associate2Net) || 0), 0);

    document.getElementById('asVehicleCount').textContent = String(activeVehicles.length);
    document.getElementById('asActual').textContent = money(totalActual);
    document.getElementById('asA1').textContent = money(totalA1);
    document.getElementById('asA2').textContent = money(totalA2);
    document.getElementById('asA1').className = totalA1 < 0 ? 'negative' : 'positive';
    document.getElementById('asA2').className = totalA2 < 0 ? 'negative' : 'positive';

    const hasNegative = activeVehicles.some(vehicle =>
      Number(vehicle.associate1Net) < 0 || Number(vehicle.associate2Net) < 0
    );
    const warning = document.getElementById('asNegativeWarning');
    warning.hidden = !hasNegative;
    warning.innerHTML = hasNegative
      ? '<b>Negative associate balance detected</b><span>At least one vehicle has a negative net balance. Review the Associate Balances tab.</span>'
      : '';

    const body = document.getElementById('asVehicles');
    if (!vehicles.length) {
      body.innerHTML = '<tr><td colspan="7" class="as-empty-cell">No registered vehicles yet.</td></tr>';
      return;
    }
    body.innerHTML = vehicles.map(vehicle => {
      const period = vehicle.periodStart && vehicle.periodEnd
        ? formatDate(vehicle.periodStart) + ' – ' + formatDate(vehicle.periodEnd)
        : 'No SOA yet';
      return '<tr><td>' + esc(vehicle.plateNumber) + '</td><td>' + esc(vehicle.tagNumber) + '</td>' +
        '<td>' + (vehicle.actualBalance == null ? '—' : money(vehicle.actualBalance)) + '</td>' +
        '<td class="' + (Number(vehicle.associate1Net) < 0 ? 'negative' : 'positive') + '">' + money(vehicle.associate1Net) + '</td>' +
        '<td class="' + (Number(vehicle.associate2Net) < 0 ? 'negative' : 'positive') + '">' + money(vehicle.associate2Net) + '</td>' +
        '<td>' + money(vehicle.unassignedNet) + '</td><td>' + esc(period) + '</td></tr>';
    }).join('');
  }

  function renderVehicleManagement(data) {
    const body = document.getElementById('asVehicleRows');
    const vehicles = data.vehicles || [];
    if (!vehicles.length) {
      body.innerHTML = '<tr><td colspan="3" class="as-empty-cell">No vehicle mappings saved yet.</td></tr>';
      return;
    }
    body.innerHTML = vehicles.map(vehicle =>
      '<tr data-as-vehicle-row data-tag="' + esc(vehicle.tagNumber) + '" data-plate="' + esc(vehicle.plateNumber) + '">' +
      '<td>' + esc(vehicle.plateNumber) + '</td><td>' + esc(vehicle.tagNumber) + '</td>' +
      '<td class="' + (String(vehicle.status).toUpperCase() === 'ACTIVE' ? 'positive' : 'negative') + '">' + esc(vehicle.status) + '</td></tr>'
    ).join('');
  }

  function renderBalances(data) {
    const vehicles = data.vehicles || [];
    const transactions = data.transactions || [];
    const rows = [];

    vehicles.forEach(vehicle => {
      const associate = {
        a1: { opening: Number(vehicle.openingAssociate1) || 0, credit: 0, debit: 0, transfer: 0 },
        a2: { opening: Number(vehicle.openingAssociate2) || 0, credit: 0, debit: 0, transfer: 0 }
      };

      transactions.forEach(transaction => {
        if (String(transaction.tagNumber) !== String(vehicle.tagNumber)) return;
        if (vehicle.latestSoaId && String(transaction.soaId) !== String(vehicle.latestSoaId)) return;
        const share1 = Number(transaction.associate1Share) || 0;
        const share2 = Number(transaction.associate2Share) || 0;
        if (share1 >= 0) associate.a1.credit += share1;
        else associate.a1.debit += Math.abs(share1);
        if (share2 >= 0) associate.a2.credit += share2;
        else associate.a2.debit += Math.abs(share2);
      });

      (data.transfers || []).forEach(transfer => {
        if (String(transfer.tagNumber) !== String(vehicle.tagNumber)) return;
        const amount = Number(transfer.amount) || 0;
        if (transfer.fromAssociate === 'ASSOCIATE_1') {
          associate.a1.transfer -= amount;
          associate.a2.transfer += amount;
        } else if (transfer.fromAssociate === 'ASSOCIATE_2') {
          associate.a2.transfer -= amount;
          associate.a1.transfer += amount;
        }
      });

      const a1 = associate.a1.opening + associate.a1.credit - associate.a1.debit + associate.a1.transfer;
      const a2 = associate.a2.opening + associate.a2.credit - associate.a2.debit + associate.a2.transfer;
      const total = a1 + a2;
      const period = vehicle.periodStart && vehicle.periodEnd
        ? formatDate(vehicle.periodStart) + ' – ' + formatDate(vehicle.periodEnd)
        : 'No SOA yet';
      const status = String(vehicle.status || 'UNKNOWN').toUpperCase();
      const statusClass = status === 'ACTIVE' ? 'positive' : 'negative';

      rows.push(
        '<tr class="as-balance-vehicle-row">' +
          '<td><strong class="as-balance-plate">' + esc(vehicle.plateNumber || 'Unassigned') + '</strong></td>' +
          '<td><span class="as-balance-tag">' + esc(vehicle.tagNumber || '—') + '</span></td>' +
          '<td><span class="as-balance-amount ' + (a1 < 0 ? 'negative' : 'positive') + '">' + money(a1) + '</span></td>' +
          '<td><span class="as-balance-amount ' + (a2 < 0 ? 'negative' : 'positive') + '">' + money(a2) + '</span></td>' +
          '<td><span class="as-balance-total ' + (total < 0 ? 'negative' : 'positive') + '">' + money(total) + '</span></td>' +
          '<td class="as-balance-period">' + esc(period) + '</td>' +
          '<td><span class="as-vehicle-status ' + statusClass + '">' + esc(status) + '</span></td>' +
        '</tr>'
      );
    });

    document.getElementById('asBalanceRows').innerHTML = rows.length
      ? rows.join('')
      : '<tr><td colspan="7" class="as-empty-cell">No associate balances yet.</td></tr>';

    const transferRows = data.transfers || [];
    const history = document.getElementById('asTransferHistoryRows');
    if (history) history.innerHTML = transferRows.length
      ? transferRows.slice().reverse().map(item => '<tr><td>' + esc(formatDate(item.createdAt)) + '</td><td>' +
        esc(item.plateNumber) + ' / ' + esc(item.tagNumber) + '</td><td>' + esc(item.fromAssociate.replace('_', ' ')) +
        '</td><td>' + esc(item.toAssociate.replace('_', ' ')) + '</td><td>' + money(item.amount) +
        '</td><td>' + esc(item.remarks || '—') + '</td><td>' + esc(item.transferredBy || '—') + '</td></tr>').join('')
      : '<tr><td colspan="7" class="as-empty-cell">No transfers yet.</td></tr>';
  }

  function renderAdjustmentVehicleOptions(data) {
    const select = document.getElementById('asAdjustmentVehicle');
    if (!select) return;
    const current = select.value;
    const vehicles = (data.vehicles || []).filter(vehicle => String(vehicle.status).toUpperCase() === 'ACTIVE');
    select.innerHTML = '<option value="">Select active vehicle</option>' + vehicles.map(vehicle =>
      '<option value="' + esc(vehicle.tagNumber) + '">' + esc(vehicle.plateNumber) + ' — Tag ' + esc(vehicle.tagNumber) + '</option>'
    ).join('');
    if (vehicles.some(vehicle => String(vehicle.tagNumber) === current)) select.value = current;
  }

  function renderHistory(data) {
    const soas = (data.soas || []).slice().sort((a, b) => String(b.periodEnd).localeCompare(String(a.periodEnd)));
    document.getElementById('asHistoryRows').innerHTML = soas.length
      ? soas.map(soa => '<tr class="as-soa-history-row" data-as-soa-id="' + esc(soa.soaId) + '" tabindex="0" title="Double-click to view SOA summary"><td>' + esc(soa.plateNumber) + '</td><td>' + esc(soa.tagNumber) + '</td>' +
        '<td>' + esc(formatDate(soa.periodStart) + ' – ' + formatDate(soa.periodEnd)) + '</td>' +
        '<td>' + money(soa.previousBalance) + '</td><td>' + money(soa.totalLoad) + '</td>' +
        '<td>' + money(soa.totalUsage) + '</td><td>' + money(soa.totalAdjustment) + '</td>' +
        '<td>' + money(soa.endingBalance) + '</td><td>' + esc(soa.transactionCount) + '</td></tr>').join('')
      : '<tr><td colspan="9" class="as-empty-cell">No SOA records saved yet.</td></tr>';
  }

  function openSoaDetail(soaId) {
    const soa = (autosweepData.soas || []).find(item => String(item.soaId) === String(soaId));
    if (!soa) return;
    const transactions = (autosweepData.transactions || []).filter(item => String(item.soaId) === String(soaId))
      .sort((a, b) => (String(a.date) + String(a.time)).localeCompare(String(b.date) + String(b.time)));
    const summary = [
      ['Previous Balance', money(soa.previousBalance)],
      ['Total Load / Top-up', money(soa.totalLoad)],
      ['Total Usage', money(soa.totalUsage)],
      ['Total Adjustment', money(soa.totalAdjustment)],
      ['Ending Balance', money(soa.endingBalance)],
      ['Transactions', String(soa.transactionCount ?? transactions.length)]
    ];
    document.getElementById('asSoaModalTitle').textContent = 'SOA Period Summary';
    document.getElementById('asSoaModalSubtitle').textContent =
      (soa.plateNumber || 'Unassigned') + ' • Tag ' + (soa.tagNumber || '—') + ' • ' +
      formatDate(soa.periodStart) + ' – ' + formatDate(soa.periodEnd);
    document.getElementById('asSoaModalSummary').innerHTML = summary.map(item =>
      '<div><small>' + esc(item[0]) + '</small><b>' + esc(item[1]) + '</b></div>'
    ).join('');
    document.getElementById('asSoaModalMeta').innerHTML =
      '<span>Account: ' + esc(soa.accountName || '—') + '</span><span>Account No.: ' + esc(soa.accountNumber || '—') +
      '</span><span>Saved by: ' + esc(soa.createdBy || '—') + '</span><span>Saved: ' + esc(soa.createdAt ? new Date(soa.createdAt).toLocaleString('en-PH') : '—') + '</span>';
    document.getElementById('asSoaModalTransactions').innerHTML = transactions.length
      ? transactions.map(item => '<tr><td>' + esc(formatDate(item.date) + (item.time ? ' ' + item.time : '')) +
        '</td><td>' + esc(item.reference || '—') + '</td><td>' + esc(item.type || '—') +
        '</td><td>' + esc(item.details || '—') + '</td><td class="' + (Number(item.amount) < 0 ? 'negative' : 'positive') + '">' +
        money(item.amount) + '</td><td>' + esc(companyLabel(item.company)) + '</td><td>' + esc(String(item.assignment || 'UNASSIGNED').replace(/_/g, ' ')) + '</td></tr>').join('')
      : '<tr><td colspan="7" class="as-empty-cell">No itemized transactions saved for this SOA.</td></tr>';
    const printButton = document.getElementById('asSoaPrintButton');
    if (printButton) printButton.onclick = () => printSoaLiquidation(soaId);
    const modal = document.getElementById('asSoaDetailModal');
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('as-modal-open');
  }


  function printSoaLiquidation(soaId) {
    const soa = (autosweepData.soas || []).find(item => String(item.soaId) === String(soaId));
    if (!soa) return;

    // The printout is scoped to the company/account currently selected by the logged-in user.
    const account = getAccount();
    const activeCompany = [
      account.activeCompany, account.selectedCompany, account.company,
      account.companyCode, account.companyName, autosweepData.company
    ].map(canonicalCompany).find(value => value === 'GREENMETAL' || value === 'GREENLIGHT') || '';
    if (!['GREENMETAL', 'GREENLIGHT'].includes(activeCompany)) {
      window.alert('Please select GEMCOR or GPI as your active company before printing this liquidation attachment.');
      return;
    }

    const allTransactions = (autosweepData.transactions || [])
      .filter(item => String(item.soaId) === String(soaId))
      .slice()
      .sort((a, b) => (String(a.date) + String(a.time)).localeCompare(String(b.date) + String(b.time)));

    const isLoad = item => /REPLENISHMENT|LOAD|TOP.?UP/i.test(String(item.type || ''));
    const isAdjustment = item => /ADJUSTMENT|CREDIT OTHER|DEBIT OTHER/i.test(String(item.type || ''));
    const isToll = item => /TOLL|USAGE/i.test(String(item.type || ''));
    const ownTransactions = allTransactions.filter(item => canonicalCompany(item.company) === activeCompany);
    const expenseTransactions = ownTransactions.filter(item => {
      const amount = Number(item.amount) || 0;
      return amount < 0 && (isToll(item) || isAdjustment(item));
    });

    const positiveAdjustments = ownTransactions
      .filter(item => isAdjustment(item) && (Number(item.amount) || 0) > 0)
      .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const negativeAdjustments = ownTransactions
      .filter(item => isAdjustment(item) && (Number(item.amount) || 0) < 0)
      .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const tollUsage = ownTransactions
      .filter(item => isToll(item) && (Number(item.amount) || 0) < 0)
      .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const totalExpense = expenseTransactions.reduce((sum, item) => sum + Math.abs(Number(item.amount) || 0), 0);

    const popup = window.open('', '_blank');
    if (!popup) { window.alert('Please allow pop-ups to print the SOA attachment.'); return; }

    const period = formatDate(soa.periodStart) + ' – ' + formatDate(soa.periodEnd);
    const rows = expenseTransactions.map(item =>
      '<tr><td>' + esc(formatDate(item.date) + (item.time ? ' ' + item.time : '')) +
      '</td><td>' + esc(item.reference || '—') + '</td><td>' + esc(item.type || 'Toll Usage') +
      '</td><td>' + esc(item.details || '—') + '</td><td class="num">' + money(item.amount) + '</td></tr>'
    ).join('');

    // Keep the statement figures visible (including negative previous balance), while
    // showing only this active company's debit transactions in the expense breakdown.
    const previousBalance = Number(soa.previousBalance) || 0;
    const totalLoad = Number(soa.totalLoad) || 0;
    const endingBalance = Number(soa.endingBalance) || 0;
    const combinedTollAndDebitAdjustments = tollUsage + negativeAdjustments;

    popup.document.open();
    popup.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Autosweep Liquidation Attachment</title><style>' +
      '@page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}html,body{width:100%;margin:0}body{font:10.5px Arial,sans-serif;color:#172338}h1{font-size:17px;margin:0 0 4px;letter-spacing:.35px}.sub{font-size:9px;color:#526276}.brand{border-bottom:3px solid #176b4a;padding:0 0 10px;margin-bottom:14px}.section-title{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;margin:16px 0 8px;padding-bottom:5px;border-bottom:1px solid #b8c3cf}.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.field{border:1px solid #dfe5eb;padding:9px;background:#f7f9fb}.label{display:block;color:#64748b;font-size:8px;text-transform:uppercase;margin-bottom:4px}.value{font-size:12px;font-weight:700}.summary{display:grid;grid-template-columns:1fr 1fr;gap:8px}.summary .field{min-height:55px}.summary .value{font-size:13px}.summary .ending{background:#f0f7f2;border-color:#bad9c4}.summary .expense{background:#fff8ef;border-color:#ead5b6}table{width:100%;border-collapse:collapse;margin-top:7px;table-layout:fixed}th{background:#eef2f6;color:#43536a;text-align:left;font-size:8px;text-transform:uppercase}th,td{padding:7px;border:1px solid #dfe5eb;vertical-align:top}td{font-size:8.5px;overflow-wrap:anywhere}.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.total-row td{font-weight:700;background:#f7f9fb}.empty{text-align:center;color:#64748b;padding:16px}.signatures{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:42px;page-break-inside:avoid}.signatures div{border-top:1px solid #68778a;padding-top:6px;text-align:center;font-size:8.5px}.footer{margin-top:18px;padding-top:7px;border-top:1px solid #dfe5eb;color:#7b8794;font-size:7.5px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}' +
      '</style></head><body><div class="brand"><h1>AUTOSWEEP RFID</h1><div class="sub">LIQUIDATION ATTACHMENT / STATEMENT OF ACCOUNT SUMMARY</div></div>' +
      '<div class="meta"><div class="field"><span class="label">Plate Number</span><span class="value">' + esc(soa.plateNumber || '—') + '</span></div>' +
      '<div class="field"><span class="label">SOA Coverage Period</span><span class="value">' + esc(period) + '</span></div></div>' +
      '<div class="section-title">Statement Summary</div><div class="summary">' +
      '<div class="field"><span class="label">Previous Balance</span><span class="value">' + money(previousBalance) + '</span></div>' +
      '<div class="field"><span class="label">Total Load / Top-up</span><span class="value">' + money(totalLoad) + '</span></div>' +
      '<div class="field"><span class="label">Adjustment (Credit)</span><span class="value">' + money(positiveAdjustments) + '</span></div>' +
      '<div class="field"><span class="label">Total Toll Usage (Including Debit Adjustment)</span><span class="value">' + money(combinedTollAndDebitAdjustments) + '</span></div>' +
      '<div class="field ending"><span class="label">Ending RFID Balance</span><span class="value">' + money(endingBalance) + '</span></div>' +
      '<div class="field expense"><span class="label">Total Expense — This Account Only</span><span class="value">' + money(totalExpense) + '</span></div></div>' +
      '<div class="section-title">Itemized Expense Transactions</div><table><thead><tr><th style="width:19%">Date / Time</th><th style="width:20%">Reference</th><th style="width:22%">Transaction</th><th style="width:23%">Details</th><th class="num" style="width:16%">Expense</th></tr></thead><tbody>' +
      (rows || '<tr><td class="empty" colspan="5">No expense transactions recorded for the currently selected account.</td></tr>') +
      (rows ? '<tr class="total-row"><td colspan="4">TOTAL EXPENSE</td><td class="num">' + money(totalExpense) + '</td></tr>' : '') +
      '</tbody></table><div class="signatures"><div>Prepared by</div><div>Checked by</div><div>Received by</div></div>' +
      '<div class="footer">Generated from LOGIS-TECH SYSTEM • SOA ID: ' + esc(soa.soaId) + '</div>' +
      '<script>window.onload=function(){setTimeout(function(){window.print()},350)};<\/script></body></html>');
    popup.document.close();
  }

  function closeSoaDetail() {
    const modal = document.getElementById('asSoaDetailModal');
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('as-modal-open');
  }

  function renderTransferOptions(data) {
    const select = document.getElementById('asTransferVehicle');
    if (!select) return;
    const current = select.value;
    const vehicles = (data.vehicles || []).filter(vehicle => String(vehicle.status).toUpperCase() === 'ACTIVE');
    select.innerHTML = '<option value="">Select active vehicle</option>' + vehicles.map(vehicle =>
      '<option value="' + esc(vehicle.tagNumber) + '">' + esc(vehicle.plateNumber) + ' — Tag ' + esc(vehicle.tagNumber) + '</option>'
    ).join('');
    if (vehicles.some(vehicle => String(vehicle.tagNumber) === current)) select.value = current;
    updateTransferPreview();
  }

  function updateTransferPreview() {
    const tag = document.getElementById('asTransferVehicle')?.value || '';
    const from = document.getElementById('asTransferFrom')?.value || 'ASSOCIATE_2';
    const vehicle = (autosweepData.vehicles || []).find(item => String(item.tagNumber) === String(tag));
    const amount = vehicle ? (from === 'ASSOCIATE_1' ? Number(vehicle.associate1Net) || 0 : Number(vehicle.associate2Net) || 0) : 0;
    const to = from === 'ASSOCIATE_1' ? 'ASSOCIATE_2' : 'ASSOCIATE_1';
    const toField = document.getElementById('asTransferTo');
    const amountField = document.getElementById('asTransferAmount');
    const button = document.getElementById('asTransferAllButton');
    if (toField) toField.value = to.replace('_', ' ');
    if (amountField) amountField.value = money(amount);
    if (button) button.disabled = !tag || amount <= 0;
  }

  function renderAll(data) {
    autosweepData = data || { vehicles: [], soas: [], transactions: [], transfers: [] };
    renderVehicleManagement(autosweepData);
    renderOverview(autosweepData);
    renderBalances(autosweepData);
    renderHistory(autosweepData);
    renderAdjustmentVehicleOptions(autosweepData);
    renderTransferOptions(autosweepData);
  }

  async function loadData() {
    const data = await callAutosweep('autosweepGetData', {});
    renderAll(data);
    return data;
  }

  window.refreshAutosweep = async function () {
    const status = document.getElementById('asConnectionStatus');
    try {
      const data = await loadData();
      if (status) {
        status.textContent = 'Database connected • ' + data.databaseEnvironment + ' environment.';
        status.classList.remove('negative');
        status.classList.add('positive');
      }
      return data;
    } catch (error) {
      if (status) {
        status.textContent = 'Database refresh failed: ' + error.message;
        status.classList.remove('positive');
        status.classList.add('negative');
      }
      throw error;
    }
  };

  function updateReviewState() {
    const rows = Array.from(document.querySelectorAll('#asReviewRows tr'));
    const assigned = rows.filter(row => row.querySelector('[data-as-assignment]')?.value && row.querySelector('[data-as-company]')?.value).length;
    const total = rows.length;
    const button = document.getElementById('asConfirmReview');
    const status = document.getElementById('asAssignmentStatus');
    if (status) status.textContent = assigned + ' of ' + total + ' transactions have company and associate assignments.';
    const hasAllocatableValue = total > 0;
    if (button) button.disabled = !hasAllocatableValue || assigned !== total || !extractedSOA ||
      !extractedSOA.vehicle || !extractedSOA.period || extractedSOA.computedEndingBalance == null;
  }

  function updateReviewSummary(data) {
    const summary = [
      ['Account Number', data.accountNumber || '—'],
      ['Previous Balance (System)', data.systemPreviousBalance == null ? 'No system balance' : money(data.systemPreviousBalance)],
      ['Total Load / Top-up', data.totalLoad == null ? '—' : money(data.totalLoad)],
      ['Total Usage', data.totalUsage == null ? '—' : money(data.totalUsage)],
      ['Total Adjustment', data.totalAdjustment == null ? '—' : money(data.totalAdjustment)],
      ['Ending Balance (Computed)', data.computedEndingBalance == null ? '—' : money(data.computedEndingBalance)]
    ];
    document.getElementById('asSummaryGrid').innerHTML = summary.map(item =>
      '<div><small>' + esc(item[0]) + '</small><b>' + esc(item[1]) + '</b></div>'
    ).join('');
  }

  function renderReview(data) {
    data.transactions = Array.isArray(data.transactions) ? data.transactions.slice() : [];
    // Keep every extracted SOA entry visible for row-by-row associate assignment.
    // If the PDF reports a total load but has no itemized replenishment rows,
    // add one review row so the credit can still be assigned individually.
    const hasLoadRows = data.transactions.some(transaction =>
      /REPLENISHMENT|LOAD\s*\/\s*TOP.?UP/i.test(String(transaction.type || '')));
    if ((Number(data.totalLoad) || 0) > 0 && !hasLoadRows) {
      data.transactions.push({
        date: (data.period || '').split(' - ')[1] || '',
        time: '',
        reference: 'SOA TOTAL LOAD',
        type: 'Load / Top-up',
        details: 'SOA Total Load / Top-up',
        amount: Math.abs(Number(data.totalLoad) || 0),
        assignment: ''
      });
    }
    const activeVehicles = (autosweepData.vehicles || []).filter(vehicle =>
      String(vehicle.status || '').toUpperCase() === 'ACTIVE');
    const matchedSystemVehicle = activeVehicles.find(vehicle =>
      String(vehicle.tagNumber).replace(/\s/g, '') === String(data.tag || '').replace(/\s/g, ''));
    const manualWrap = document.getElementById('asManualVehicleWrap');
    const manualSelect = document.getElementById('asManualVehicle');
    if (manualSelect) {
      manualSelect.innerHTML = '<option value="">Select registered Tag Number</option>' + activeVehicles.map(vehicle =>
        '<option value="' + esc(String(vehicle.tagNumber || '').replace(/\\s/g, '')) + '">' +
        esc(String(vehicle.tagNumber || '').replace(/\\s/g, '')) + ' - ' + esc(vehicle.plateNumber) + '</option>'
      ).join('');
      manualSelect.value = '';
      manualSelect.onchange = () => {
        const selected = activeVehicles.find(vehicle =>
          String(vehicle.tagNumber || '').replace(/\\s/g, '') === manualSelect.value
        );
        data.selectedPlateNumber = selected ? selected.plateNumber : '';
        data.selectedVehicle = selected || null;
        data.vehicle = selected ? { plate: selected.plateNumber, tagNumber: String(selected.tagNumber || '').trim() } : null;

        // Selected Tag Number is the registered database identifier; show only the Tag Number.
        data.tag = selected ? String(selected.tagNumber || '').trim().replace(/\\s/g, '') : '';
        const detectedTag = document.getElementById('asDetectedTag');
        if (detectedTag) detectedTag.textContent = data.tag || 'No Tag Number registered for this selection';
        extractedSOA.tag = data.tag;

        data.systemPreviousBalance = selected && selected.systemBalance != null ? Number(selected.systemBalance) : null;
        data.computedEndingBalance = data.systemPreviousBalance == null ? null : Math.round((
          data.systemPreviousBalance + (Number(data.totalLoad) || 0) - Math.abs(Number(data.totalUsage) || 0) + (Number(data.totalAdjustment) || 0)
        ) * 100) / 100;
        document.getElementById('asDetectedPlate').textContent = selected ? selected.plateNumber : 'Please select a registered Tag Number.';
        const warning = document.getElementById('asReviewWarning');
        if (warning && selected) {
          warning.textContent = warning.textContent
            .split(' • ')
            .filter(message => message !== 'Autosweep Tag Number was not detected.' &&
              message !== 'Select the correct registered plate manually before saving.')
            .join(' • ');
          warning.hidden = !warning.textContent;
        }
        updateReviewSummary(data);
        updateReviewState();
      };
    }
    if (manualWrap) manualWrap.hidden = !!matchedSystemVehicle;
    if (matchedSystemVehicle) {
      data.selectedPlateNumber = matchedSystemVehicle.plateNumber;
      data.selectedVehicle = matchedSystemVehicle;
    } else {
      data.selectedPlateNumber = '';
      data.selectedVehicle = null;
    }
    const balanceVehicle = matchedSystemVehicle || null;
    data.systemPreviousBalance = balanceVehicle && balanceVehicle.systemBalance != null
      ? Number(balanceVehicle.systemBalance) : null;
    data.computedEndingBalance = data.systemPreviousBalance == null ? null : Math.round((
      data.systemPreviousBalance + (Number(data.totalLoad) || 0) - Math.abs(Number(data.totalUsage) || 0) + (Number(data.totalAdjustment) || 0)
    ) * 100) / 100;
    document.getElementById('asDetectedPeriod').textContent = data.period || 'Not detected';
    document.getElementById('asDetectedTag').textContent = data.tag || 'Not detected';
    document.getElementById('asDetectedPlate').textContent = data.vehicle
      ? data.vehicle.plate : 'Select a Tag Number to display its plate.';
    document.getElementById('asDetectedBalance').textContent =
      data.endingBalance == null ? 'Not detected' : money(data.endingBalance);
    document.getElementById('asReviewCount').textContent = data.transactions.length + ' transactions' + ((Number(data.totalLoad) || 0) > 0 ? ' • Load ' + money(data.totalLoad) : '');

    updateReviewSummary(data);

    const warnings = [];
    if (!data.period) warnings.push('Statement period was not detected.');
    if (!data.tag) warnings.push('Autosweep Tag Number was not detected.');
    if (!data.vehicle) warnings.push('Select the correct registered plate manually before saving.');
    if (data.systemPreviousBalance == null) warnings.push('No existing system balance was found for this vehicle. Ask ADMIN to set an opening balance first. The PDF Previous Balance will be ignored.');
    if (data.computedEndingBalance != null && data.endingBalance != null && Math.abs(data.computedEndingBalance - Number(data.endingBalance)) > 0.01) {
      warnings.push('Computed ending balance (' + money(data.computedEndingBalance) + ') differs from the PDF ending balance (' + money(data.endingBalance) + '). The system-computed value will be saved.');
    }
    if (!data.transactions.length && !(Number(data.totalLoad) > 0)) warnings.push('No transaction rows or load amount were extracted.');
    if (data.totalUsage != null) {
      const extractedUsage = Math.abs(data.transactions.filter(item => /TOLL|USAGE/i.test(item.type))
        .reduce((sum, item) => sum + Number(item.amount || 0), 0));
      if (Math.abs(extractedUsage - data.totalUsage) > 0.01) {
        warnings.push('Extracted toll rows total ' + money(extractedUsage) + ' but the SOA reports ' + money(data.totalUsage) + '. Review before saving.');
      }
    }
    const warning = document.getElementById('asReviewWarning');
    warning.hidden = !warnings.length;
    warning.textContent = warnings.join(' • ');

    const defaultCompany = canonicalCompany(autosweepData.company || getAccount().company || getAccount().activeCompany || '');
    document.getElementById('asReviewRows').innerHTML = data.transactions.map((transaction, index) => {
      const selectedCompany = canonicalCompany(transaction.company || defaultCompany);
      return '<tr><td>' + esc(transaction.date + ' ' + transaction.time) + '</td>' +
      '<td>' + esc(transaction.reference) + '</td><td>' + esc(transaction.type) + '</td>' +
      '<td>' + esc(transaction.details) + '</td><td class="' + (transaction.amount < 0 ? 'negative' : 'positive') + '">' +
      money(transaction.amount) + '</td><td><select data-as-company="' + index + '">' +
      '<option value="">Select company</option><option value="GREENMETAL"' + (selectedCompany === 'GREENMETAL' ? ' selected' : '') + '>GEMCOR</option>' +
      '<option value="GREENLIGHT"' + (selectedCompany === 'GREENLIGHT' ? ' selected' : '') + '>GPI</option></select></td>' +
      '<td><select data-as-assignment="' + index + '">' +
      '<option value="">Select associate</option><option value="ASSOCIATE_1">Associate 1</option>' +
      '<option value="ASSOCIATE_2">Associate 2</option><option value="SHARED">Shared (50/50)</option></select></td></tr>';
    }).join('');

    document.querySelectorAll('[data-as-company]').forEach(select => {
      select.addEventListener('change', () => {
        data.transactions[Number(select.dataset.asCompany)].company = select.value;
        updateReviewState();
      });
    });
    document.querySelectorAll('[data-as-assignment]').forEach(select => {
      select.addEventListener('change', () => {
        data.transactions[Number(select.dataset.asAssignment)].assignment = select.value;
        updateReviewState();
      });
    });
    document.getElementById('asReviewCard').hidden = false;
    document.getElementById('asSaveNotice').hidden = true;
    updateReviewState();
  }

  window.initializeAutosweep = function () {
    const root = document.querySelector('.autosweep-page');
    if (!root) return;
    if (root.dataset.ready === 'true') {
      if (typeof window.refreshAutosweep === 'function') window.refreshAutosweep();
      return;
    }
    root.dataset.ready = 'true';

    const historyBody = document.getElementById('asHistoryRows');
    if (historyBody) {
      historyBody.addEventListener('dblclick', event => {
        const row = event.target.closest('tr[data-as-soa-id]');
        if (row) openSoaDetail(row.dataset.asSoaId);
      });
      historyBody.addEventListener('keydown', event => {
        if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('tr[data-as-soa-id]')) {
          event.preventDefault();
          openSoaDetail(event.target.dataset.asSoaId);
        }
      });
    }
    root.querySelectorAll('[data-as-soa-close]').forEach(button => button.addEventListener('click', closeSoaDetail));
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeSoaDetail();
    });

    root.querySelectorAll('[data-tab]').forEach(button => {
      button.addEventListener('click', () => {
        root.querySelectorAll('[data-tab]').forEach(item => item.classList.toggle('active', item === button));
        root.querySelectorAll('.as-view').forEach(view => view.classList.toggle('active', view.id === 'as-' + button.dataset.tab));
      });
    });

    const role = getRole();
    if (role === 'ADMIN') {
      root.querySelectorAll('[data-admin-only]').forEach(element => { element.hidden = false; });
      const dateField = document.getElementById('asAdjustmentDate');
      if (dateField && !dateField.value) {
        const now = new Date();
        dateField.value = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
      }
    }
    if (!['ADMIN', 'LOGISTICS'].includes(role)) {
      document.getElementById('asConnectionStatus').textContent = 'Autosweep Monitoring is available to ADMIN and LOGISTICS accounts only.';
      document.getElementById('asConnectionStatus').classList.add('negative');
      root.querySelectorAll('button, input, select').forEach(control => { control.disabled = true; });
      return;
    }

    if (role === 'ADMIN') {
      const transferForm = document.getElementById('asBalanceTransferForm');
      transferForm.addEventListener('submit', async event => {
        event.preventDefault();
        const tagNumber = document.getElementById('asTransferVehicle').value;
        const fromAssociate = document.getElementById('asTransferFrom').value;
        const vehicle = (autosweepData.vehicles || []).find(item => String(item.tagNumber) === String(tagNumber));
        const amount = vehicle ? (fromAssociate === 'ASSOCIATE_1' ? Number(vehicle.associate1Net) || 0 : Number(vehicle.associate2Net) || 0) : 0;
        if (!tagNumber || amount <= 0) {
          setMessage('asTransferMessage', 'No positive balance is available to transfer.', true);
          return;
        }
        const fromLabel = fromAssociate.replace('_', ' ');
        const toAssociate = fromAssociate === 'ASSOCIATE_1' ? 'ASSOCIATE_2' : 'ASSOCIATE_1';
        if (!window.confirm('Transfer the FULL ' + money(amount) + ' balance from ' + fromLabel + ' to ' + toAssociate.replace('_', ' ') + ' for ' + vehicle.plateNumber + '?')) return;
        const button = document.getElementById('asTransferAllButton');
        button.disabled = true;
        setMessage('asTransferMessage', 'Processing balance transfer…', false);
        try {
          const result = await callAutosweep('autosweepSaveBalanceTransfer', {
            tagNumber: tagNumber, fromAssociate: fromAssociate, toAssociate: toAssociate,
            amount: amount, remarks: document.getElementById('asTransferRemarks').value
          });
          await loadData();
          document.getElementById('asTransferRemarks').value = '';
          setMessage('asTransferMessage', 'Transferred ' + money(result.amount) + ' successfully. Total vehicle balance is unchanged.', false);
        } catch (error) {
          setMessage('asTransferMessage', error.message, true);
          await loadData().catch(() => {});
        } finally {
          button.disabled = false;
          updateTransferPreview();
        }
      });
      document.getElementById('asTransferVehicle').addEventListener('change', updateTransferPreview);
      document.getElementById('asTransferFrom').addEventListener('change', updateTransferPreview);

      const adjustmentForm = document.getElementById('asBalanceAdjustmentForm');
      adjustmentForm.addEventListener('submit', async event => {
        event.preventDefault();
        const button = document.getElementById('asSaveBalanceAdjustment');
        button.disabled = true;
        setMessage('asAdjustmentMessage', 'Saving opening balance…', false);
        try {
          const result = await callAutosweep('autosweepSaveBalanceAdjustment', {
            tagNumber: document.getElementById('asAdjustmentVehicle').value,
            amount: document.getElementById('asAdjustmentAmount').value,
            assignment: document.getElementById('asAdjustmentAssignment').value,
            effectiveDate: document.getElementById('asAdjustmentDate').value,
            remarks: document.getElementById('asAdjustmentRemarks').value
          });
          adjustmentForm.reset();
          const dateField = document.getElementById('asAdjustmentDate');
          const now = new Date();
          dateField.value = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
          document.getElementById('asAdjustmentAssignment').value = 'ASSOCIATE_1';
          await loadData();
          setMessage('asAdjustmentMessage', 'Opening balance saved for ' + result.plateNumber + '. Associate balances have been recalculated.', false);
        } catch (error) {
          setMessage('asAdjustmentMessage', error.message, true);
        } finally {
          button.disabled = false;
        }
      });
    }

    const vehicleForm = document.getElementById('asVehicleForm');
    vehicleForm.addEventListener('submit', async event => {
      event.preventDefault();
      const button = document.getElementById('asSaveVehicle');
      button.disabled = true;
      setMessage('asVehicleMessage', 'Saving vehicle mapping…', false);
      try {
        await callAutosweep('autosweepSaveVehicle', {
          plateNumber: document.getElementById('asPlateNumber').value,
          tagNumber: document.getElementById('asTagNumber').value,
          status: document.getElementById('asVehicleStatus').value
        });
        vehicleForm.reset();
        document.getElementById('asVehicleStatus').value = 'ACTIVE';
        await loadData();
        setMessage('asVehicleMessage', 'Vehicle mapping saved successfully.', false);
      } catch (error) {
        setMessage('asVehicleMessage', error.message, true);
      } finally {
        button.disabled = false;
      }
    });

    const fileInput = document.getElementById('asSoaFile');
    fileInput.addEventListener('change', event => {
      const file = event.target.files && event.target.files[0];
      document.getElementById('asFileName').textContent = file ? file.name : 'No file selected';
      document.getElementById('asUploadMsg').textContent = file
        ? 'PDF selected. Click Read SOA to extract and review its contents.'
        : 'Select an Autosweep SOA PDF.';
      document.getElementById('asReviewCard').hidden = true;
      extractedSOA = null;
    });

    document.getElementById('asReview').addEventListener('click', async () => {
      const file = fileInput.files && fileInput.files[0];
      const message = document.getElementById('asUploadMsg');
      if (!file) { message.textContent = 'Please select an SOA PDF first.'; return; }
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        message.textContent = 'Please upload a PDF file.';
        return;
      }
      const button = document.getElementById('asReview');
      button.disabled = true;
      button.textContent = 'Reading PDF…';
      message.textContent = 'Extracting statement details and transactions. Please wait…';
      try {
        extractedSOA = await readPDF(file);
        renderReview(extractedSOA);
        message.textContent = 'PDF reading complete. Review the extracted details and assign all transactions.';
      } catch (error) {
        console.error('Autosweep PDF extraction failed', error);
        message.textContent = 'Unable to read this PDF: ' + error.message;
      } finally {
        button.disabled = false;
        button.textContent = 'Read SOA & Detect Vehicle';
      }
    });

    document.getElementById('asConfirmReview').addEventListener('click', async () => {
      if (!extractedSOA) return;
      const notice = document.getElementById('asSaveNotice');
      const button = document.getElementById('asConfirmReview');
      const dates = (extractedSOA.period || '').split(' - ');
      if (dates.length !== 2 || extractedSOA.computedEndingBalance == null || extractedSOA.systemPreviousBalance == null || !extractedSOA.vehicle || !extractedSOA.selectedPlateNumber) {
        notice.hidden = false;
        notice.textContent = 'Cannot save: verify the statement period, ending balance, and active Tag Number to Plate mapping.';
        return;
      }
      button.disabled = true;
      button.textContent = 'Saving values…';
      notice.hidden = false;
      notice.textContent = 'Sending extracted values only. The original PDF is not included.';
      try {
        const result = await callAutosweep('autosweepSaveSOA', {
          accountName: extractedSOA.accountName,
          accountNumber: extractedSOA.accountNumber,
          tagNumber: extractedSOA.tag,
          plateNumber: extractedSOA.selectedPlateNumber,
          periodStart: dates[0],
          periodEnd: dates[1],
          previousBalance: extractedSOA.systemPreviousBalance,
          totalLoad: extractedSOA.totalLoad ?? 0,
          totalUsage: extractedSOA.totalUsage ?? 0,
          totalAdjustment: extractedSOA.totalAdjustment ?? 0,
          endingBalance: extractedSOA.computedEndingBalance,
          transactions: extractedSOA.transactions.map(transaction => ({
            date: transaction.date,
            time: transaction.time,
            reference: transaction.reference,
            type: transaction.type,
            details: transaction.details,
            amount: transaction.amount,
            assignment: transaction.assignment,
            company: transaction.company
          }))
        });
        notice.textContent = 'Saved successfully. System Previous Balance: ' + money(result.previousBalance) +
          ' • New Ending Balance: ' + money(result.endingBalance) + '. ' + result.transactionCount +
          ' transactions recorded for ' + result.plateNumber + '. Original PDF was not stored.';
        document.getElementById('asUploadMsg').textContent = 'Autosweep SOA saved to the active company database.';
        await loadData();
        window.dispatchEvent(new CustomEvent('logistech:autosweep-saved', { detail: result }));
      } catch (error) {
        notice.textContent = 'Save failed: ' + error.message;
      } finally {
        button.disabled = false;
        button.textContent = 'Confirm & Save';
      }
    });

    (async function bootstrap() {
      const status = document.getElementById('asConnectionStatus');
      status.textContent = 'Connecting to the active company database…';
      try {
        if (role === 'ADMIN') {
          const setup = await callAutosweep('autosweepSetupSheets', {});
          if (setup.created && setup.created.length) {
            status.textContent = 'Database connected. Created: ' + setup.created.join(', ');
          }
        }
        const data = await loadData();
        status.textContent = 'Database connected • ' + data.databaseEnvironment + ' environment.';
        status.classList.remove('negative');
        status.classList.add('positive');
      } catch (error) {
        status.textContent = 'Database connection failed: ' + error.message;
        status.classList.remove('positive');
        status.classList.add('negative');
      }
    })();
  };
})();