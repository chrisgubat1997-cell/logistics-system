/* LOGIS-TECH SYSTEM — Global table pagination
 * Applies to data tables across static and dynamically loaded modules.
 * Default: 10 visible data rows per page.
 */
(function () {
  'use strict';
  if (window.__LOGISTECH_TABLE_PAGINATION__) return;
  window.__LOGISTECH_TABLE_PAGINATION__ = true;

  var PAGE_SIZE = 10;
  var states = new WeakMap();
  var scheduled = false;
  var styleId = 'logistech-global-table-pagination-style';

  function addStyles() {
    if (document.getElementById(styleId)) return;
    var style = document.createElement('style');
    style.id = styleId;
    style.textContent = [
      '.lt-pagination-hidden{display:none!important;}',
      '.lt-table-pagination{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 2px 4px;margin:0 0 12px;color:var(--text-secondary,#64748b);font-size:12px;}',
      '.lt-pagination-summary{line-height:1.5;}',
      '.lt-pagination-controls{display:flex;align-items:center;gap:8px;margin-left:auto;}',
      '.lt-pagination-page{min-width:76px;text-align:center;font-weight:600;color:var(--text-primary,#334155);font-variant-numeric:tabular-nums;}',
      '.lt-pagination-btn{display:inline-flex;align-items:center;justify-content:center;width:32px;height:30px;border:1px solid var(--border-color,#dbe2ea);border-radius:8px;background:var(--card-bg,#fff);color:var(--text-primary,#334155);font-size:20px;line-height:1;cursor:pointer;transition:background .15s ease,border-color .15s ease,opacity .15s ease;}',
      '.lt-pagination-btn:hover:not(:disabled){background:var(--hover-bg,#f1f5f9);border-color:var(--primary-color,#64748b);}',
      '.lt-pagination-btn:disabled{opacity:.35;cursor:not-allowed;}',
      '.lt-table-pagination[hidden]{display:none!important;}',
      '@media(max-width:600px){.lt-table-pagination{align-items:flex-start}.lt-pagination-controls{margin-left:0}}'
    ].join('');
    document.head.appendChild(style);
  }

  function excluded(table) {
    return table.matches('[data-no-pagination],.no-pagination,.no-paginate,.lt-pagination-table') ||
      !!table.closest('.lt-pagination, [data-no-pagination]');
  }

  function getState(table) {
    var state = states.get(table);
    if (!state) {
      state = { page: 0, signature: '', pager: null, body: null };
      states.set(table, state);
    }
    return state;
  }

  function getDataRows(table) {
    var body = table.tBodies && table.tBodies.length ? table.tBodies[0] : null;
    if (!body) return { body: null, rows: [], visible: [] };
    var rows = Array.prototype.slice.call(body.rows);
    rows.forEach(function (row) { row.classList.remove('lt-pagination-hidden'); });
    var visible = rows.filter(function (row) {
      if (row.hidden || row.getAttribute('aria-hidden') === 'true') return false;
      if (row.style && row.style.display === 'none') return false;
      return window.getComputedStyle(row).display !== 'none';
    });
    return { body: body, rows: rows, visible: visible };
  }

  function createPager(table, state) {
    var pager = document.createElement('div');
    pager.className = 'lt-table-pagination';
    pager.setAttribute('role', 'navigation');
    pager.setAttribute('aria-label', 'Table pages');

    var summary = document.createElement('span');
    summary.className = 'lt-pagination-summary';

    var controls = document.createElement('div');
    controls.className = 'lt-pagination-controls';

    var previous = document.createElement('button');
    previous.type = 'button';
    previous.className = 'lt-pagination-btn';
    previous.textContent = '‹';
    previous.setAttribute('aria-label', 'Previous page');
    previous.title = 'Previous page';

    var pageLabel = document.createElement('span');
    pageLabel.className = 'lt-pagination-page';
    pageLabel.setAttribute('aria-live', 'polite');

    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'lt-pagination-btn';
    next.textContent = '›';
    next.setAttribute('aria-label', 'Next page');
    next.title = 'Next page';

    previous.addEventListener('click', function () {
      if (state.page > 0) { state.page--; render(table); }
    });
    next.addEventListener('click', function () {
      state.page++;
      render(table);
    });

    controls.appendChild(previous);
    controls.appendChild(pageLabel);
    controls.appendChild(next);
    pager.appendChild(summary);
    pager.appendChild(controls);

    var anchor = table;
    anchor.insertAdjacentElement('afterend', pager);
    state.pager = pager;
    state.summary = summary;
    state.pageLabel = pageLabel;
    state.previous = previous;
    state.next = next;
  }

  function render(table) {
    if (!table || !table.isConnected || excluded(table)) return;
    var state = getState(table);
    var data = getDataRows(table);
    if (!data.body) return;

    if (!data.rows.length) {
      if (state.pager) state.pager.hidden = true;
      return;
    }

    var signature = data.visible.map(function (row) {
      return row.getAttribute('data-row-id') || row.textContent.trim().slice(0, 100);
    }).join('\u241f');
    if (state.signature && signature !== state.signature) state.page = 0;
    state.signature = signature;

    var total = data.visible.length;
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    state.page = Math.max(0, Math.min(state.page, pages - 1));

    var start = state.page * PAGE_SIZE;
    var end = Math.min(start + PAGE_SIZE, total);
    var visibleSet = new Set(data.visible.slice(start, end));

    data.rows.forEach(function (row) {
      row.classList.toggle('lt-pagination-hidden', !visibleSet.has(row));
    });

    if (!state.pager || !state.pager.isConnected) createPager(table, state);
    state.pager.hidden = false;
    state.summary.textContent = total
      ? 'Showing ' + (start + 1) + '–' + end + ' of ' + total + ' rows'
      : 'No records to display';
    state.pageLabel.textContent = 'Page ' + (state.page + 1) + ' of ' + pages;
    state.previous.disabled = state.page === 0;
    state.next.disabled = state.page >= pages - 1;
  }

  function scan(root) {
    addStyles();
    var scope = root && root.querySelectorAll ? root : document;
    if (scope.matches && scope.matches('table')) render(scope);
    scope.querySelectorAll('table').forEach(render);
  }

  var scheduledRoot = null;
  function schedule(root) {
    root = root && root.querySelectorAll ? root : document;
    if (scheduled) {
      if (scheduledRoot !== root) scheduledRoot = document;
      return;
    }
    scheduled = true;
    scheduledRoot = root;
    window.requestAnimationFrame(function () {
      var scope = scheduledRoot || document;
      scheduled = false;
      scheduledRoot = null;
      scan(scope);
    });
  }

  function init() {
    scan(document);
    var observer = new MutationObserver(function (mutations) {
      var scanRoot = null;
      mutations.forEach(function (mutation) {
        var needsScan = Array.prototype.some.call(mutation.addedNodes, function (node) {
          if (node.nodeType !== 1) return false;
          if (node.matches && node.matches('.lt-table-pagination')) return false;
          return (node.matches && node.matches('table,tbody,tr')) ||
            (node.querySelector && node.querySelector('table,tbody,tr'));
        });
        if (needsScan) {
          var pageRoot = mutation.target && mutation.target.closest
            ? mutation.target.closest('.page')
            : null;
          if (!scanRoot) scanRoot = pageRoot || document;
          else if (scanRoot !== (pageRoot || document)) scanRoot = document;
        }
      });
      if (scanRoot) schedule(scanRoot);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    // Re-evaluate tables after existing search/filter controls change row visibility.
    document.addEventListener('input', function (event) {
      if (event.target && event.target.matches('input,select,textarea')) {
        schedule(event.target.closest('.page') || document);
      }
    });
    document.addEventListener('change', function (event) {
      if (event.target && event.target.matches('input,select,textarea')) {
        schedule(event.target.closest('.page') || document);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
