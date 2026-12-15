/* LOGIS-TECH ADMIN ROLE PREVIEW — UI simulation only. */
(function () {
  'use strict';
  const KEY = 'logitechRolePreview';
  const ROLES = [
    { value: 'SALES', label: 'Sales', desc: 'Sales orders and customer workflows', icon: '📈' },
    { value: 'LOGISTICS', label: 'Logistics', desc: 'Delivery, fleet and Autosweep tools', icon: '🚚' },
    { value: 'FINANCE', label: 'Finance', desc: 'Invoice and finance workflows', icon: '💼' },
    { value: 'PAYMENT', label: 'Payment', desc: 'Payment recording and monitoring', icon: '💳' },
    { value: 'PRODUCTION', label: 'Production', desc: 'Job orders and plant monitoring', icon: '🏭' },
    { value: 'ACCOUNTING', label: 'Accounting', desc: 'Accounting and request monitoring', icon: '🧾' }
  ];
  function actualRole() {
    try {
      const saved = JSON.parse(localStorage.getItem('logitechUser') || '{}');
      const account = saved.account || saved.user || saved.profile || saved;
      return String(account.role || account.ROLE || account.accountType || account.account_type || account.accounttype || account.type || '').trim().toUpperCase();
    } catch (_) { return ''; }
  }
  function previewRole() {
    if (actualRole() !== 'ADMIN') return '';
    try {
      const value = sessionStorage.getItem(KEY) || '';
      return ROLES.some(role => role.value === value) ? value : '';
    } catch (_) { return ''; }
  }
  window.logitechGetEffectiveRole = function () { return previewRole() || actualRole(); };
  window.logitechIsRolePreview = function () { return !!previewRole(); };

  function addStyles() {
    if (document.getElementById('rolePreviewStyles')) return;
    const style = document.createElement('style');
    style.id = 'rolePreviewStyles';
    style.textContent = `
      #rolePreviewOpen{border:1px solid rgba(37,99,235,.28);background:rgba(37,99,235,.08);color:var(--text-primary,#17324d);border-radius:8px;padding:8px 11px;font:700 11px/1.2 Arial,sans-serif;letter-spacing:.04em;cursor:pointer;white-space:nowrap}
      #rolePreviewOpen:hover{background:rgba(37,99,235,.15)}
      #rolePreviewModal{position:fixed;inset:0;z-index:2147482500;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(8,18,32,.55);backdrop-filter:blur(5px)}
      #rolePreviewModal.is-open{display:flex}
      #rolePreviewDialog{width:min(560px,100%);max-height:85vh;overflow:auto;background:var(--surface,#fff);color:var(--text-primary,#17251f);border:1px solid var(--border-color,#dfe5eb);border-radius:18px;padding:25px;box-shadow:0 24px 80px rgba(0,0,0,.25)}
      #rolePreviewDialog h2{margin:0 0 7px;font-size:20px}#rolePreviewDialog p{margin:0;color:var(--text-secondary,#667085);font-size:13px;line-height:1.55}
      #rolePreviewChoices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:20px 0}
      .role-preview-choice{display:flex;gap:11px;align-items:center;text-align:left;padding:13px;border:1px solid var(--border-color,#dfe5eb);border-radius:12px;background:var(--surface,#fff);color:inherit;cursor:pointer}
      .role-preview-choice[aria-pressed=true]{border-color:#2563eb;background:rgba(37,99,235,.08);box-shadow:0 0 0 2px rgba(37,99,235,.12)}
      .role-preview-choice .rp-icon{font-size:23px}.role-preview-choice strong{display:block;font-size:13px}.role-preview-choice small{display:block;margin-top:3px;color:var(--text-secondary,#667085);font-size:11px;line-height:1.35}
      #rolePreviewActions{display:flex;justify-content:flex-end;gap:9px;margin-top:16px}
      #rolePreviewActions button{border-radius:9px;padding:10px 16px;font-weight:700;font-size:12px;cursor:pointer}
      #rolePreviewCancel{border:1px solid var(--border-color,#dfe5eb);background:transparent;color:inherit}
      #rolePreviewStart{border:0;background:#1d4ed8;color:#fff}
      #rolePreviewBanner{position:fixed;top:0;left:0;right:0;z-index:2147482000;display:none;align-items:center;justify-content:center;gap:14px;padding:9px 16px;background:#fff4d6;color:#7a4b00;border-bottom:1px solid #edcf8a;font:700 12px/1.3 Arial,sans-serif;box-shadow:0 3px 14px rgba(0,0,0,.08)}
      #rolePreviewBanner.is-active{display:flex}#rolePreviewExit{border:0;border-radius:7px;padding:7px 11px;background:#7a4b00;color:#fff;font-weight:700;cursor:pointer}
      body.role-preview-active{padding-top:38px}
      @media(max-width:600px){#rolePreviewChoices{grid-template-columns:1fr}#rolePreviewDialog{padding:19px}#rolePreviewOpen{font-size:10px;padding:7px}}
    `;
    document.head.appendChild(style);
  }
  function buildUI() {
    if (actualRole() !== 'ADMIN') return;
    addStyles();
    const greeting = document.getElementById('welcomeUser');
    if (greeting && !document.getElementById('rolePreviewOpen')) {
      const button = document.createElement('button');
      button.id = 'rolePreviewOpen'; button.type = 'button'; button.textContent = 'PREVIEW USER VIEW';
      button.title = 'Preview the system as another role';
      button.addEventListener('click', openModal);
      greeting.insertAdjacentElement('afterend', button);
    }
    if (!document.getElementById('rolePreviewModal')) {
      const modal = document.createElement('div');
      modal.id = 'rolePreviewModal';
      modal.innerHTML = '<section id="rolePreviewDialog" role="dialog" aria-modal="true" aria-labelledby="rolePreviewTitle"><h2 id="rolePreviewTitle">Preview User View</h2><p>Select a role to see the LOGIS-TECH interface from that user’s perspective. This is a temporary, read-only UI preview; your actual ADMIN account and permissions remain unchanged.</p><div id="rolePreviewChoices"></div><div id="rolePreviewActions"><button id="rolePreviewCancel" type="button">Cancel</button><button id="rolePreviewStart" type="button" disabled>Preview Selected Role</button></div></section>';
      modal.addEventListener('click', event => { if (event.target === modal) closeModal(); });
      document.body.appendChild(modal);
      modal.querySelector('#rolePreviewCancel').addEventListener('click', closeModal);
      modal.querySelector('#rolePreviewStart').addEventListener('click', startPreview);
      const choices = modal.querySelector('#rolePreviewChoices');
      ROLES.forEach(role => {
        const choice = document.createElement('button');
        choice.type = 'button'; choice.className = 'role-preview-choice'; choice.dataset.role = role.value;
        choice.setAttribute('aria-pressed', 'false');
        choice.innerHTML = '<span class="rp-icon">' + role.icon + '</span><span><strong>' + role.label + '</strong><small>' + role.desc + '</small></span>';
        choice.addEventListener('click', () => {
          choices.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button === choice)));
          modal.querySelector('#rolePreviewStart').disabled = false;
          modal.querySelector('#rolePreviewStart').dataset.role = role.value;
        });
        choices.appendChild(choice);
      });
    }
    if (!document.getElementById('rolePreviewBanner')) {
      const banner = document.createElement('div');
      banner.id = 'rolePreviewBanner';
      banner.innerHTML = '<span id="rolePreviewBannerText">PREVIEW MODE</span><span>Read-only UI preview</span><button id="rolePreviewExit" type="button">← BACK TO ADMIN</button>';
      document.body.appendChild(banner);
      banner.querySelector('#rolePreviewExit').addEventListener('click', exitPreview);
    }
    syncPreviewUI();
  }
  function openModal() {
    const modal = document.getElementById('rolePreviewModal');
    if (!modal) return;
    modal.classList.add('is-open');
    modal.querySelectorAll('.role-preview-choice').forEach(button => button.setAttribute('aria-pressed', 'false'));
    const start = modal.querySelector('#rolePreviewStart');
    start.disabled = true; delete start.dataset.role;
  }
  function closeModal() { const modal = document.getElementById('rolePreviewModal'); if (modal) modal.classList.remove('is-open'); }
  function startPreview() {
    const role = document.getElementById('rolePreviewStart').dataset.role;
    if (!ROLES.some(item => item.value === role) || actualRole() !== 'ADMIN') return;
    try { sessionStorage.setItem(KEY, role); } catch (_) { return; }
    closeModal(); syncPreviewUI(); refreshRoleViews();
  }
  function exitPreview() {
    try { sessionStorage.removeItem(KEY); } catch (_) {}
    syncPreviewUI(); refreshRoleViews();
  }
  function syncPreviewUI() {
    const role = previewRole();
    document.body.classList.toggle('role-preview-active', !!role);
    const banner = document.getElementById('rolePreviewBanner');
    if (banner) {
      banner.classList.toggle('is-active', !!role);
      const label = ROLES.find(item => item.value === role);
      const text = document.getElementById('rolePreviewBannerText');
      if (text) text.textContent = role ? 'PREVIEWING: ' + (label ? label.label.toUpperCase() : role) : '';
    }
    const open = document.getElementById('rolePreviewOpen');
    if (open) open.hidden = !!role;
    const greeting = document.getElementById('welcomeUser');
    if (greeting && role) {
      const saved = JSON.parse(localStorage.getItem('logitechUser') || '{}');
      const account = saved.account || saved.user || saved;
      const name = account.fullname || account.fullName || account.username || 'USER';
      const hour = new Date().getHours();
      greeting.textContent = (hour < 12 ? 'GOOD MORNING' : 'GOOD AFTERNOON') + ', ' + name + ' · ' + role;
    }
    document.querySelectorAll('#rolePreviewOpen').forEach(button => { button.hidden = !!role; });
  }
  function refreshRoleViews() {
    if (typeof window.loadUserAccount === 'function') window.loadUserAccount();
    window.dispatchEvent(new CustomEvent('logitech:role-preview-changed'));
  }
  // Prevent data-changing actions while the admin is only inspecting a role.
  document.addEventListener('submit', function (event) {
    if (!previewRole()) return;
    event.preventDefault(); event.stopImmediatePropagation();
    window.alert('Preview mode is read-only. Exit preview to make changes.');
  }, true);
  document.addEventListener('click', function (event) {
    if (!previewRole()) return;
    const control = event.target.closest('button, [role="button"], input[type="submit"], input[type="button"], a');
    if (!control || control.closest('#rolePreviewBanner, #rolePreviewModal, .sidebar, .topbar, [data-role-preview-safe="true"]')) return;
    const label = [control.innerText, control.value, control.getAttribute('aria-label'), control.title, control.id, control.getAttribute('onclick')].filter(Boolean).join(' ');
    if (/\b(save|create|add|update|edit|delete|remove|cancel|void|post|submit|approve|reject|issue|record|assign|transfer|upload|import|reconcile|liquidat)\b/i.test(label)) {
      event.preventDefault(); event.stopImmediatePropagation();
      window.alert('Preview mode is read-only. Exit preview to make changes.');
    }
  }, true);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });
  document.addEventListener('DOMContentLoaded', buildUI);
  window.addEventListener('pageshow', buildUI);
  window.addEventListener('logitech:role-preview-changed', buildUI);
})();
