/* =========================================================
   LOGIS-TECH SYSTEM
   DASHBOARD JAVASCRIPT
   VERSION: 20261014-02

   PURPOSE:
   - Dashboard summary
   - Sales Order overview
   - Delivery overview
   - Finance snapshot
   - Fleet status
   - Attention required
   - Recent activity

   CURRENT DATA SOURCE:
   Google Apps Script API / Google Sheets
   LocalStorage is used only as a fallback when the API is unavailable
   ========================================================= */

(function () {
    "use strict";

    const DASHBOARD_API_URL =
        "https://script.google.com/macros/s/AKfycbyC7CzJL5zRf607d9q_ru93UeAoeeZqkBZMDpKo-XQzKBrS6KKXRFQYMY7c8O9o9lrX/exec";

    // The dashboard runs inside its own iframe, so it must attach the
    // authenticated session token itself (the parent page's fetch wrapper
    // does not run inside this window).
    function getDashboardSessionToken() {
        try {
            const user = JSON.parse(localStorage.getItem("logitechUser") || "{}");
            return String(user.sessionToken || user.session_token || user.token || "").trim();
        } catch (error) {
            console.warn("Unable to read dashboard session:", error);
            return "";
        }
    }

    let lastDashboardData = null;

    /* =====================================================
       STORAGE KEYS
       ===================================================== */

    const STORAGE_KEYS = {

        salesOrders: [
            "logitechSalesOrders",
            "logisTechSalesOrders",
            "salesOrders",
            "salesOrderRecords"
        ],

        deliveries: [
            "logitechDeliveries",
            "logisTechDeliveries",
            "deliveries",
            "deliveryRecords"
        ],

        deliveryReceipts: [
            "logitechDeliveryReceipts",
            "logisTechDeliveryReceipts",
            "deliveryReceipts",
            "deliveryReceiptRecords",
            "drRecords"
        ],

        invoices: [
            "logitechInvoices",
            "logisTechInvoices",
            "invoices",
            "invoiceRecords"
        ],

        payments: [
            "logitechPayments",
            "logisTechPayments",
            "payments",
            "paymentRecords",
            "logitechPaymentRecords"
        ],

        fleet: [
            "logitechFleet",
            "logisTechFleet",
            "fleet",
            "fleetRecords",
            "vehicles",
            "vehicleRecords"
        ]
    };


    /* =====================================================
       INITIALIZATION
       ===================================================== */

    document.addEventListener("DOMContentLoaded", function () {
        initializeDashboard();
    });


    window.initializeDashboard = initializeDashboard;


    function initializeDashboard() {

        updateDashboardDate();
        initializeProductionAccuracyFilters();
        applyDashboardRoleVisibility();
        bindDashboardEvents();
        refreshDashboard();

    }


    /* =====================================================
       EVENT BINDINGS
       ===================================================== */

    function bindDashboardEvents() {

        const refreshButton =
            document.getElementById("dashboardRefreshBtn");

        if (refreshButton) {
            refreshButton.addEventListener("click", function () {
                refreshDashboard(true);
            });
        }


        ["productionAccuracyMonth", "productionAccuracyYear"].forEach(function (id) {
            const control = document.getElementById(id);
            if (control) control.addEventListener("change", function () { refreshDashboard(true); });
        });

        const periodSelect =
            document.getElementById("salesOrderPeriod");

        if (periodSelect) {
            periodSelect.addEventListener("change", function () {
                refreshSalesOrderChart();
            });
        }


        document
            .querySelectorAll(".quick-action-btn")
            .forEach(function (button) {

                button.addEventListener("click", function () {

                    const action =
                        button.dataset.action;

                    handleQuickAction(action);

                });

            });

    }


    /* =====================================================
       REFRESH DASHBOARD
       ===================================================== */

    async function refreshDashboard(showLoading) {

        const refreshButton =
            document.getElementById("dashboardRefreshBtn");

        if (showLoading && refreshButton) {
            refreshButton.classList.add("is-loading");
            refreshButton.textContent = "Refreshing...";
        }

        try {
            const data = await collectDashboardData();
            lastDashboardData = data;

            applyDashboardRoleVisibility();
            updateSummaryCards(data);
            updateJOProductionOverview(data);
            updateProductionAccuracy(data.productionAccuracy);
            updateCollectionsOverview(data);
            updateSalesOrderPerformance(data);
            updateDeliveryPerformance(data);
            updateFinanceSnapshot(data);
            updateFleetStatus(data);
            updateAttentionRequired(data);
            updateRecentActivity(data);

        } catch (error) {
            console.error("LOGIS-TECH Dashboard Error:", error);
            showDashboardDataError();
        } finally {
            if (showLoading && refreshButton) {
                refreshButton.classList.remove("is-loading");
                refreshButton.textContent = "Refresh";
            }
        }
    }


    /* =====================================================
       COLLECT DATA FROM GOOGLE APPS SCRIPT
    ===================================================== */

    async function collectDashboardData() {

        const actions = [
            ["salesOrders", "getSalesOrders"],
            ["deliveryReceipts", "getDashboardDeliveryReceipts"],
            ["invoices", "getDashboardInvoices"],
            ["payments", "getDashboardPayments"],
            ["fleetAnalytics", "getFleetDashboardData"],
            ["productionAccuracy", "getProductionAccuracyDashboard"]
        ];

        const results = await Promise.all(
            actions.map(async function (entry) {
                try {
                    const sessionToken = getDashboardSessionToken();
                    if (!sessionToken) {
                        throw new Error("AUTH_REQUIRED: Please log out and log in again.");
                    }

                    const response = await fetch(DASHBOARD_API_URL, {
                        method: "POST",
                        headers: {
                            "Content-Type": "text/plain;charset=utf-8"
                        },
                        body: JSON.stringify({
                            action: entry[1],
                            data: entry[0] === "productionAccuracy"
                                ? Object.assign({ sessionToken: sessionToken }, getProductionAccuracyPeriod())
                                : { sessionToken: sessionToken }
                        })
                    });

                    if (!response.ok) {
                        throw new Error("HTTP " + response.status);
                    }

                    const result = await response.json();

                    if (result && result.success === false) {
                        throw new Error(result.error || (entry[1] + " failed"));
                    }

                    return [entry[0], (entry[0] === "productionAccuracy" || entry[0] === "fleetAnalytics") ? result : normalizeDashboardRecords(result, entry[0])];
                } catch (error) {
                    console.warn("Dashboard API request failed:", entry[1], error);
                    return [entry[0], null];
                }
            })
        );

        const apiData = {};
        results.forEach(function (entry) {
            apiData[entry[0]] = entry[1];
        });

        const demoMode = (function () {
            try {
                const account = JSON.parse(localStorage.getItem("logitechUser") || "{}");
                return String(account.databaseEnvironment || "LIVE").trim().toUpperCase() === "DEMO";
            } catch (error) {
                return false;
            }
        })();
        const fallback = function (keys) {
            // Never allow legacy LIVE localStorage records to leak into DEMO.
            return demoMode ? [] : readStorageArray(keys);
        };

        const salesOrders = apiData.salesOrders !== null
            ? apiData.salesOrders
            : fallback(STORAGE_KEYS.salesOrders);

        const deliveryReceipts = apiData.deliveryReceipts !== null
            ? apiData.deliveryReceipts
            : fallback(STORAGE_KEYS.deliveryReceipts);

        const invoices = apiData.invoices !== null
            ? apiData.invoices
            : fallback(STORAGE_KEYS.invoices);

        const payments = apiData.payments !== null
            ? apiData.payments
            : fallback(STORAGE_KEYS.payments);

        const fleetPayload = apiData.fleetAnalytics;
        const deliveries = fleetPayload && Array.isArray(fleetPayload.deliveries)
            ? fleetPayload.deliveries
            : (demoMode ? [] : fallback(STORAGE_KEYS.deliveries));

        const fleet = fleetPayload && Array.isArray(fleetPayload.vehicles)
            ? fleetPayload.vehicles
            : fallback(STORAGE_KEYS.fleet);

        return {
            salesOrders: salesOrders,
            deliveries: deliveries,
            deliveryReceipts: deliveryReceipts,
            invoices: invoices,
            payments: payments,
            fleet: fleet,
            productionAccuracy: apiData.productionAccuracy
        };
    }


    function normalizeDashboardRecords(result, collectionName) {
        // Some Apps Script actions return the records directly as an array.
        if (Array.isArray(result)) {
            return result;
        }

        if (!result || typeof result !== "object") {
            throw new Error("Empty or invalid dashboard API response.");
        }

        if (result.success === false) {
            throw new Error(result.error || result.message || "Dashboard API request failed.");
        }

        // The API may return the named collection, for example:
        // { success: true, salesOrders: [...], data: [...], count: 10 }
        // or { success: true, data: { salesOrders: [...] } }.
        const candidateKeys = {
            salesOrders: ["salesOrders", "sales_orders", "records", "items"],
            deliveryReceipts: ["deliveryReceipts", "deliveryReceipt", "delivery_receipts", "receipts", "records", "items"],
            invoices: ["invoices", "invoiceRecords", "records", "items"],
            payments: ["payments", "paymentRecords", "records", "items"]
        };

        const keys = candidateKeys[collectionName] || ["records", "items"];

        for (const key of keys) {
            if (Array.isArray(result[key])) {
                return result[key];
            }
        }

        if (Array.isArray(result.data)) {
            return result.data;
        }

        if (result.data && typeof result.data === "object") {
            for (const key of keys) {
                if (Array.isArray(result.data[key])) {
                    return result.data[key];
                }
            }

            if (Array.isArray(result.data.records)) {
                return result.data.records;
            }

            if (Array.isArray(result.data.items)) {
                return result.data.items;
            }
        }

        // Only treat a response as a valid empty collection when it clearly
        // reports success and contains a known empty-list/count structure.
        if (
            result.success === true &&
            (
                result.count === 0 ||
                result.total === 0 ||
                result.totalCount === 0 ||
                result.data === null
            )
        ) {
            return [];
        }

        throw new Error(
            "Unrecognized " + collectionName + " API response shape."
        );
    }


    function showDashboardDataError() {
        const activityList =
            document.getElementById("dashboardActivityList");

        if (activityList) {
            activityList.innerHTML =
                '<div class="empty-dashboard-state"><span>!</span><div><strong>Unable to load live data</strong><p>Please refresh or check the Apps Script API.</p></div></div>';
        }
    }


    /* =====================================================
       LOCAL STORAGE READER
       ===================================================== */

    function readStorageArray(keys) {

        for (let i = 0; i < keys.length; i++) {

            const key = keys[i];

            try {

                const raw =
                    localStorage.getItem(key);

                if (!raw) {
                    continue;
                }

                const parsed =
                    JSON.parse(raw);

                if (Array.isArray(parsed)) {
                    return parsed;
                }

                if (
                    parsed &&
                    Array.isArray(parsed.data)
                ) {
                    return parsed.data;
                }

                if (
                    parsed &&
                    Array.isArray(parsed.records)
                ) {
                    return parsed.records;
                }

            } catch (error) {

                console.warn(
                    "Dashboard storage read error:",
                    key,
                    error
                );

            }

        }

        return [];

    }




    /* =====================================================
       JO REGISTER & PRODUCTION OVERVIEW
       Uses the existing Sales Order API data; no extra API call.
    ===================================================== */
    function getDashboardField(record, candidates) {
        if (!record || typeof record !== "object") return "";
        const keys = Object.keys(record);
        for (const candidate of candidates) {
            if (record[candidate] !== undefined && record[candidate] !== null && record[candidate] !== "") {
                return record[candidate];
            }
            const match = keys.find(key => key.toLowerCase() === candidate.toLowerCase());
            if (match && record[match] !== undefined && record[match] !== null && record[match] !== "") {
                return record[match];
            }
        }
        return "";
    }

    const DASHBOARD_JO_FIELDS = [
        "jobOrder", "job_order", "JOB_ORDER", "jo", "JO", "joNumber", "jo_number", "jobOrderNumber"
    ];
    const DASHBOARD_POSTED_FIELDS = [
        "postedToProduction", "POSTED_TO_PRODUCTION", "productionPostingStatus", "productionStatus"
    ];

    function hasDashboardField(records, candidates) {
        return records.some(record => {
            if (!record || typeof record !== "object") return false;
            const keys = Object.keys(record).map(key => key.toLowerCase());
            return candidates.some(candidate => keys.includes(candidate.toLowerCase()));
        });
    }

    function hasDashboardJO(record) {
        return Boolean(String(getDashboardField(record, DASHBOARD_JO_FIELDS) || "").trim());
    }

    function isDashboardPostedToProduction(record) {
        const value = normalizeStatus(getDashboardField(record, DASHBOARD_POSTED_FIELDS));
        return ["posted", "yes", "true", "1", "sent"].includes(value);
    }


    function initializeProductionAccuracyFilters() {
        const monthSelect = document.getElementById("productionAccuracyMonth");
        const yearSelect = document.getElementById("productionAccuracyYear");
        const now = new Date();
        if (monthSelect && !monthSelect.options.length) {
            monthSelect.innerHTML = Array.from({length:12}, function(_, i) {
                const date = new Date(2020, i, 1);
                return '<option value="' + (i + 1) + '">' + escapeHtml(date.toLocaleDateString("en-PH", {month:"long"})) + '</option>';
            }).join("");
        }
        if (yearSelect && !yearSelect.options.length) {
            const current = now.getFullYear();
            yearSelect.innerHTML = Array.from({length:7}, function(_, i) {
                const year = current - 3 + i;
                return '<option value="' + year + '">' + year + '</option>';
            }).join("");
        }
        if (monthSelect && !monthSelect.value) monthSelect.value = String(now.getMonth() + 1);
        if (yearSelect && !yearSelect.value) yearSelect.value = String(now.getFullYear());
    }

    function getProductionAccuracyPeriod() {
        return {
            month: Number(document.getElementById("productionAccuracyMonth")?.value || new Date().getMonth() + 1),
            year: Number(document.getElementById("productionAccuracyYear")?.value || new Date().getFullYear())
        };
    }

    function updateProductionAccuracy(data) {
        const ids = ["productionAccuracyRate","productionAccuracyRingValue","productionQtyReceived","productionQtyReceivedToDate","productionQtyCompleted","productionQtyBalance","productionCompletionRate","productionAheadQty","productionOnTimeQty","productionDelayedQty","productionClassifiedTotal","productionAccuracyBasis","productionAccuracyNote"];
        if (!data || data.success === false) {
            ids.forEach(function(id) { setText(id, "—"); });
            setText("productionAccuracyNote", data && data.message ? data.message : "Unable to load production accuracy. Check Apps Script deployment and access.");
            const trend = document.getElementById("productionAccuracyTrend");
            if (trend) trend.innerHTML = '<div class="collections-empty">Production data is currently unavailable.</div>';
            return;
        }
        const n = value => Number(value) || 0;
        const fmt = value => formatNumber(n(value)) + " Assy";
        const pct = value => n(value).toFixed(1) + "%";
        const accuracy = Math.max(0, Math.min(100, n(data.onTimeAccuracy)));
        setText("productionAccuracyRate", pct(accuracy));
        setText("productionAccuracyRingValue", pct(accuracy));
        const ring = document.getElementById("productionAccuracyRing");
        if (ring) ring.style.background = "conic-gradient(#16865B 0deg, #16865B " + (accuracy * 3.6) + "deg, #DDE7EF " + (accuracy * 3.6) + "deg, #DDE7EF 360deg)";
        setText("productionAccuracyBasis", fmt(data.onTimeQty) + " On Time / " + fmt(data.classifiedCompletedQty) + " classified completed");
        setText("productionQtyReceived", fmt(data.receivedThisMonth));
        setText("productionQtyReceivedToDate", fmt(data.receivedToDate));
        setText("productionQtyCompleted", fmt(data.completedThisMonth));
        setText("productionQtyBalance", fmt(data.remainingBalance));
        setText("productionCompletionRate", pct(data.completionRate));
        setText("productionAheadQty", fmt(data.aheadQty));
        setText("productionOnTimeQty", fmt(data.onTimeQty));
        setText("productionDelayedQty", fmt(data.delayedQty));
        setText("productionClassifiedTotal", fmt(data.classifiedCompletedQty) + " classified");
        const denominator = Math.max(0.0001, n(data.aheadQty) + n(data.onTimeQty) + n(data.delayedQty));
        [["Ahead",data.aheadQty,"productionAheadBar","productionAheadPct"],["On Time",data.onTimeQty,"productionOnTimeBar","productionOnTimePct"],["Delayed",data.delayedQty,"productionDelayedBar","productionDelayedPct"]].forEach(function(row) {
            const value = n(row[1]), percent = value / denominator * 100;
            const bar = document.getElementById(row[2]);
            if (bar) bar.style.width = percent.toFixed(2) + "%";
            setText(row[3], pct(percent));
        });
        const note = n(data.unclassifiedQty) > 0
            ? fmt(data.unclassifiedQty) + " completed quantity has no RDD and is excluded from accuracy. "
            : "";
        setText("productionAccuracyNote", note + (data.legacyBaselineIncluded
            ? "Existing progress totals were imported using their last saved completion date (or last progress update date if missing); older split completion history may not be available. New updates record each quantity increase with its completion date and RDD."
            : "New updates record each quantity increase with its completion date and RDD."));
        renderProductionAccuracyTrend(Array.isArray(data.monthlyTrend) ? data.monthlyTrend : []);
    }

    function renderProductionAccuracyTrend(months) {
        const chart = document.getElementById("productionAccuracyTrend");
        if (!chart) return;
        if (!months.length) {
            chart.innerHTML = '<div class="collections-empty">No monthly completion history yet.</div>';
            return;
        }
        const max = Math.max(1, ...months.map(x => (Number(x.ahead)||0) + (Number(x.onTime)||0) + (Number(x.delayed)||0)));
        chart.innerHTML = months.map(function(item) {
            const a=Number(item.ahead)||0, o=Number(item.onTime)||0, d=Number(item.delayed)||0, total=a+o+d;
            const ah=a/max*100, oh=o/max*100, dh=d/max*100;
            const tooltip=item.label+" "+item.year+" | Ahead: "+formatNumber(a)+" Assy ("+(total?a/total*100:0).toFixed(1)+"%) | On Time: "+formatNumber(o)+" Assy ("+(total?o/total*100:0).toFixed(1)+"%) | Delayed: "+formatNumber(d)+" Assy ("+(total?d/total*100:0).toFixed(1)+"%) | Total: "+formatNumber(total)+" Assy";
            return '<div class="production-trend-month" title="'+escapeHtml(tooltip)+'" aria-label="'+escapeHtml(tooltip)+'"><strong>'+formatNumber(total)+'</strong><div class="production-trend-stack"><i class="ahead" style="height:'+ah+'%"></i><i class="ontime" style="height:'+oh+'%"></i><i class="delayed" style="height:'+dh+'%"></i></div><span>'+escapeHtml(item.label)+'</span></div>';
        }).join("");
    }

    function updateJOProductionOverview(data) {
        const orders = Array.isArray(data.salesOrders) ? data.salesOrders : [];
        const withJO = orders.filter(hasDashboardJO);
        const posted = orders.filter(isDashboardPostedToProduction);
        const awaitingJO = posted.filter(order => !hasDashboardJO(order));
        const notPosted = orders.filter(order => !isDashboardPostedToProduction(order));
        const hasJOData = orders.length === 0 || hasDashboardField(orders, DASHBOARD_JO_FIELDS);
        const hasPostingData = orders.length === 0 || hasDashboardField(orders, DASHBOARD_POSTED_FIELDS);

        setText("dashboardJOAssigned", hasJOData ? formatNumber(withJO.length) : "—");
        setText("dashboardJOPending", hasJOData && hasPostingData ? formatNumber(awaitingJO.length) + " awaiting JO" : "JO data unavailable");
        setText("dashboardProductionPosted", hasPostingData ? formatNumber(posted.length) : "—");
        setText("dashboardProductionNotPosted", hasPostingData ? formatNumber(notPosted.length) + " not posted" : "Posting data unavailable");
        setText("dashboardProductionSO", formatNumber(orders.length));
        setText("dashboardProductionJO", hasJOData ? formatNumber(withJO.length) : "—");
        setText("dashboardProductionAwaitingJO", hasJOData && hasPostingData ? formatNumber(awaitingJO.length) : "—");
        setText("dashboardProductionPostedCount", hasPostingData ? formatNumber(posted.length) : "—");
    }

    /* =====================================================
       MONTHLY COLLECTIONS
    ===================================================== */
    function updateCollectionsOverview(data) {
        const payments = Array.isArray(data.payments) ? data.payments : [];
        const now = new Date();
        const months = [];
        for (let offset = 5; offset >= 0; offset--) {
            const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
            months.push({
                year: date.getFullYear(),
                monthIndex: date.getMonth(),
                label: date.toLocaleDateString("en-PH", { month: "short" }),
                value: 0
            });
        }
        payments.forEach(payment => {
            const date = parseDate(getPaymentDate(payment));
            if (!date) return;
            const month = months.find(item => item.year === date.getFullYear() && item.monthIndex === date.getMonth());
            if (month) month.value += getRecordAmount(payment);
        });
        const thisMonth = months[months.length - 1];
        const total = payments.reduce((sum, payment) => sum + getRecordAmount(payment), 0);
        setText("dashboardCollectionsMonth", formatCurrency(thisMonth ? thisMonth.value : 0));
        setText("dashboardCollectionsTotal", formatCurrency(total));
        const chart = document.getElementById("dashboardCollectionsChart");
        if (!chart) return;
        const max = Math.max(1, ...months.map(item => item.value));
        chart.innerHTML = months.map(item => {
            const height = item.value > 0 ? Math.max(7, Math.round(item.value / max * 82)) : 3;
            return '<div class="collections-month" title="' + escapeHtml(item.label + " " + item.year + ": " + formatCurrency(item.value)) + '">' +
                '<strong>' + escapeHtml(item.value > 0 ? formatCompactCurrency(item.value) : "₱0") + '</strong>' +
                '<div class="collections-month-bar" style="height:' + height + 'px"></div>' +
                '<span>' + escapeHtml(item.label) + '</span></div>';
        }).join("");
    }

    function formatCompactCurrency(value) {
        const amount = Number(value) || 0;
        if (amount >= 1000000) return "₱" + (amount / 1000000).toFixed(1) + "M";
        if (amount >= 1000) return "₱" + (amount / 1000).toFixed(1) + "k";
        return "₱" + Math.round(amount).toLocaleString("en-PH");
    }

    /* =====================================================
       ROLE-BASED DASHBOARD VISIBILITY
    ===================================================== */
    function applyDashboardRoleVisibility() {
        let role = "";
        try {
            const saved = JSON.parse(localStorage.getItem("logitechUser") || "{}");
            const account = saved.account || saved.user || saved;
            role = String(account.role || account.ROLE || account.accountType || account.account_type || account.type || "").trim().toUpperCase();
        } catch (error) {
            console.warn("Dashboard role could not be read:", error);
        }
        const scopes = {
            finance: ["ADMIN", "SALES", "FINANCE", "PAYMENT"],
            fleet: ["ADMIN", "LOGISTICS"],
            production: ["ADMIN", "PRODUCTION", "SALES", "LOGISTICS", "FINANCE", "PAYMENT"]
        };
        document.querySelectorAll("[data-role-scope]").forEach(element => {
            const scope = element.getAttribute("data-role-scope");
            const allowed = scopes[scope] || [];
            const visible = !role || allowed.includes(role);
            element.classList.toggle("dashboard-role-hidden", !visible);
        });
    }


    /* =====================================================
       SUMMARY CARDS
       ===================================================== */

    function updateSummaryCards(data) {

        const salesOrders =
            data.salesOrders;

        const deliveries =
            data.deliveries;

        const invoices =
            data.invoices;

        const payments =
            data.payments;

        const fleet =
            data.fleet;


        const totalSO =
            salesOrders.length;

        const activeDelivery =
            deliveries.filter(
                isActiveDelivery
            ).length;

        const pendingInvoice =
            invoices.filter(
                isPendingInvoice
            ).length;

        const outstandingPayment =
            calculateOutstandingPayment(
                invoices,
                payments
            );

        const delayedOrders =
            salesOrders.filter(
                isDelayedOrder
            ).length;

        const activeFleet =
            fleet.filter(
                isActiveVehicle
            ).length;


        setText(
            "dashboardTotalSO",
            formatNumber(totalSO)
        );

        setText(
            "dashboardSOThisMonth",
            formatNumber(
                countCurrentMonth(
                    salesOrders,
                    getSalesOrderDate
                )
            ) + " this month"
        );


        setText(
            "dashboardActiveDelivery",
            formatNumber(activeDelivery)
        );

        setText(
            "dashboardDeliveredToday",
            formatNumber(
                countToday(
                    deliveries,
                    getDeliveryDate
                )
            ) + " delivered today"
        );


        setText(
            "dashboardPendingInvoice",
            formatNumber(pendingInvoice)
        );


        setText(
            "dashboardOutstandingPayment",
            formatCurrency(
                outstandingPayment
            )
        );


        setText(
            "dashboardPaymentCount",
            formatNumber(
                payments.length
            ) + " payment records"
        );


        setText(
            "dashboardDelayedOrders",
            formatNumber(delayedOrders)
        );


        setText(
            "dashboardFleetActive",
            formatNumber(activeFleet)
        );


        setText(
            "dashboardFleetMaintenance",
            formatNumber(
                fleet.filter(
                    isMaintenanceVehicle
                ).length
            ) + " maintenance"
        );

    }


    /* =====================================================
       SALES ORDER PERFORMANCE
       ===================================================== */

    function updateSalesOrderPerformance(data) {

        const salesOrders =
            data.salesOrders;


        const total =
            salesOrders.length;


        const open =
            salesOrders.filter(
                isOpenSalesOrder
            ).length;


        const completed =
            salesOrders.filter(
                isCompletedSalesOrder
            ).length;


        const cancelled =
            salesOrders.filter(
                isCancelledSalesOrder
            ).length;


        setText(
            "dashboardSOTotal",
            formatNumber(total)
        );

        setText(
            "dashboardSOOpen",
            formatNumber(open)
        );

        setText(
            "dashboardSOCompleted",
            formatNumber(completed)
        );

        setText(
            "dashboardSOCancelled",
            formatNumber(cancelled)
        );


        refreshSalesOrderChart();

    }


    function refreshSalesOrderChart() {

        const periodSelect = document.getElementById("salesOrderPeriod");
        const period = periodSelect ? periodSelect.value : "6months";
        const salesOrders = lastDashboardData
            ? lastDashboardData.salesOrders
            : readStorageArray(STORAGE_KEYS.salesOrders);
        const chartData = buildSalesChartData(salesOrders, period);
        const chart = document.getElementById("salesOrderMonthlyChart");
        if (!chart) return;

        const maxValue = Math.max(1, ...chartData.map(function (item) { return item.value; }));
        chart.innerHTML = chartData.map(function (item) {
            const height = item.value > 0 ? Math.max(5, Math.round(item.value / maxValue * 100)) : 2;
            const label = item.month + " " + item.year;
            return '<div class="bar-item" title="' + escapeHtml(label + ": " + formatNumber(item.value) + " Sales Orders") + '">' +
                '<strong class="bar-value">' + formatNumber(item.value) + '</strong>' +
                '<div class="bar-track"><div class="bar-fill" style="height:' + height + '%"></div></div>' +
                '<span class="bar-month">' + escapeHtml(item.month) + '</span>' +
                '</div>';
        }).join("");
    }


    function buildSalesChartData(
        salesOrders,
        period
    ) {

        const now = new Date();

        const months = [];


        let count = 6;


        if (period === "3months") {
            count = 3;
        }

        if (period === "12months") {
            count = 12;
        }


        for (
            let i = count - 1;
            i >= 0;
            i--
        ) {

            const date =
                new Date(
                    now.getFullYear(),
                    now.getMonth() - i,
                    1
                );


            months.push({

                month:
                    date.toLocaleDateString(
                        "en-US",
                        {
                            month: "short"
                        }
                    ).toUpperCase(),

                year:
                    date.getFullYear(),

                monthIndex:
                    date.getMonth(),

                value: 0

            });

        }


        salesOrders.forEach(function (order) {

            const date =
                parseDate(
                    getSalesOrderDate(order)
                );


            if (!date) {
                return;
            }


            months.forEach(function (item) {

                if (
                    item.year ===
                        date.getFullYear() &&
                    item.monthIndex ===
                        date.getMonth()
                ) {

                    item.value++;

                }

            });

        });


        return months;

    }


    /* =====================================================
       DELIVERY PERFORMANCE
       ===================================================== */

    function updateDeliveryPerformance(data) {

        const deliveries =
            data.deliveries;

        const deliveryReceipts =
            data.deliveryReceipts;


        const records =
            deliveries.length
                ? deliveries
                : deliveryReceipts;


        const total =
            records.length;


        const onTime =
            records.filter(
                isOnTimeDelivery
            ).length;


        const delayed =
            records.filter(
                isDelayedDelivery
            ).length;


        const delivered =
            records.filter(
                isDeliveredRecord
            ).length;


        const rate =
            total > 0
                ? Math.round(
                    (onTime / total) * 100
                )
                : 0;


        const averageLeadTime =
            calculateAverageLeadTime(
                records
            );


        setText(
            "dashboardOnTimeRate",
            rate + "%"
        );


        setText(
            "dashboardOnTimeCount",
            formatNumber(onTime)
        );


        setText(
            "dashboardDelayedCount",
            formatNumber(delayed)
        );


        setText(
            "dashboardDeliveredCount",
            formatNumber(delivered)
        );


        setText(
            "dashboardLeadTime",
            averageLeadTime
                ? averageLeadTime + " days"
                : "—"
        );


        const circle =
            document.getElementById(
                "deliveryPerformanceCircle"
            );


        if (circle) {

            circle.style.background =
                "conic-gradient(" +
                "#334155 " +
                (rate * 3.6) +
                "deg, " +
                "#edf1f6 " +
                (rate * 3.6) +
                "deg)";

        }

    }


    /* =====================================================
       FINANCE
       ===================================================== */

    function updateFinanceSnapshot(data) {

        const invoices =
            data.invoices;

        const payments =
            data.payments;

        const salesOrders =
            data.salesOrders;


        const soValue =
            salesOrders.reduce(
                function (total, order) {

                    return (
                        total +
                        getRecordAmount(order)
                    );

                },
                0
            );


        const invoiced =
            invoices.reduce(
                function (total, invoice) {

                    return (
                        total +
                        getRecordAmount(invoice)
                    );

                },
                0
            );


        const paid =
            payments.reduce(
                function (total, payment) {

                    return (
                        total +
                        getRecordAmount(payment)
                    );

                },
                0
            );


        const outstanding =
            Math.max(
                0,
                invoiced - paid
            );


        setText(
            "dashboardSOValue",
            formatCurrency(soValue)
        );


        setText(
            "dashboardInvoiced",
            formatCurrency(invoiced)
        );


        setText(
            "dashboardPaid",
            formatCurrency(paid)
        );


        setText(
            "dashboardFinanceOutstanding",
            formatCurrency(outstanding)
        );


        updateFinanceProgress(
            "invoiced",
            soValue,
            invoiced
        );

    }


    function updateFinanceProgress(
        type,
        total,
        value
    ) {

        const fill =
            document.querySelector(
                '[data-finance-progress="' +
                type +
                '"]'
            );


        if (!fill) {
            return;
        }


        let percentage = 0;


        if (total > 0) {

            percentage =
                Math.min(
                    100,
                    Math.round(
                        (value / total) * 100
                    )
                );

        }


        fill.style.width =
            percentage + "%";

    }


    /* =====================================================
       FLEET
       ===================================================== */

    function updateFleetStatus(data) {

        const fleet =
            data.fleet;


        const available =
            fleet.filter(
                isAvailableVehicle
            ).length;


        const onDelivery =
            fleet.filter(
                isOnDeliveryVehicle
            ).length;


        const maintenance =
            fleet.filter(
                isMaintenanceVehicle
            ).length;


        const inactive =
            fleet.filter(
                isInactiveVehicle
            ).length;


        setText(
            "fleetAvailable",
            formatNumber(available)
        );


        setText(
            "fleetOnDelivery",
            formatNumber(onDelivery)
        );


        setText(
            "fleetMaintenance",
            formatNumber(maintenance)
        );


        setText(
            "fleetInactive",
            formatNumber(inactive)
        );

    }


    /* =====================================================
       ATTENTION REQUIRED
       ===================================================== */

    function updateAttentionRequired(data) {

        const container =
            document.getElementById(
                "dashboardAttentionList"
            );


        if (!container) {
            return;
        }


        const attention = [];


        const delayed =
            data.salesOrders.filter(
                isDelayedOrder
            );


        const pendingInvoice =
            data.invoices.filter(
                isPendingInvoice
            );


        const maintenance =
            data.fleet.filter(
                isMaintenanceVehicle
            );

        const awaitingJO =
            data.salesOrders.filter(function(order) {
                return isDashboardPostedToProduction(order) && !hasDashboardJO(order);
            });

        if (awaitingJO.length > 0) {
            attention.push({
                title: awaitingJO.length + " Sales Order awaiting JO Number",
                description: "Review the JO Register and assign the pending Job Order numbers."
            });
        }


        if (delayed.length > 0) {

            attention.push({

                title:
                    delayed.length +
                    " delayed Sales Order" +
                    (
                        delayed.length > 1
                            ? "s"
                            : ""
                    ),

                description:
                    "Review delayed orders and delivery commitments."

            });

        }


        if (pendingInvoice.length > 0) {

            attention.push({

                title:
                    pendingInvoice.length +
                    " pending invoice" +
                    (
                        pendingInvoice.length > 1
                            ? "s"
                            : ""
                    ),

                description:
                    "Check delivered orders that still require invoicing."

            });

        }


        if (maintenance.length > 0) {

            attention.push({

                title:
                    maintenance.length +
                    " vehicle" +
                    (
                        maintenance.length > 1
                            ? "s"
                            : ""
                    ) +
                    " under maintenance",

                description:
                    "Review fleet availability and maintenance schedule."

            });

        }


        if (
            attention.length === 0
        ) {

            container.innerHTML = `
                <div class="attention-empty">
                    No urgent attention required.
                </div>
            `;

            return;

        }


        container.innerHTML =
            attention
                .slice(0, 6)
                .map(function (item) {

                    return `
                        <div class="attention-item">
                            <div class="attention-dot"></div>

                            <div class="attention-content">
                                <div class="attention-title">
                                    ${escapeHtml(item.title)}
                                </div>

                                <div class="attention-description">
                                    ${escapeHtml(item.description)}
                                </div>
                            </div>
                        </div>
                    `;

                })
                .join("");

    }


    /* =====================================================
       RECENT ACTIVITY
       ===================================================== */

    function updateRecentActivity(data) {

        const container =
            document.getElementById(
                "dashboardActivityList"
            );


        const countElement =
            document.getElementById(
                "activityCount"
            );


        if (!container) {
            return;
        }


        const activities =
            buildRecentActivities(data);


        if (countElement) {

            countElement.textContent =
                activities.length + " recent";

        }


        if (activities.length === 0) {

            container.innerHTML = `
                <div class="activity-empty">
                    No recent activity available.
                </div>
            `;

            return;

        }


        container.innerHTML =
            activities
                .slice(0, 8)
                .map(function (item) {

                    return `
                        <div class="activity-item">

                            <div class="activity-icon">
                                ${escapeHtml(item.icon)}
                            </div>

                            <div class="activity-content">

                                <div class="activity-title">
                                    ${escapeHtml(item.title)}
                                </div>

                                <div class="activity-description">
                                    ${escapeHtml(item.description)}
                                </div>

                            </div>

                            <div class="activity-time">
                                ${escapeHtml(item.time)}
                            </div>

                        </div>
                    `;

                })
                .join("");

    }


    function buildRecentActivities(data) {

        const activities = [];


        data.salesOrders
            .slice()
            .sort(
                sortByNewest(
                    getSalesOrderDate
                )
            )
            .slice(0, 4)
            .forEach(function (order) {

                activities.push({

                    date:
                        parseDate(
                            getSalesOrderDate(order)
                        ),

                    icon: "SO",

                    title:
                        "Sales Order",

                    description:
                        getRecordReference(order) ||
                        "New sales order record",

                    time:
                        formatRelativeTime(
                            getSalesOrderDate(order)
                        )

                });

            });


        data.payments
            .slice()
            .sort(
                sortByNewest(
                    getPaymentDate
                )
            )
            .slice(0, 3)
            .forEach(function (payment) {

                activities.push({

                    date:
                        parseDate(
                            getPaymentDate(payment)
                        ),

                    icon: "₱",

                    title:
                        "Payment",

                    description:
                        getRecordReference(payment) ||
                        "Payment recorded",

                    time:
                        formatRelativeTime(
                            getPaymentDate(payment)
                        )

                });

            });


        data.deliveries
            .slice()
            .sort(
                sortByNewest(
                    getDeliveryDate
                )
            )
            .slice(0, 3)
            .forEach(function (delivery) {

                activities.push({

                    date:
                        parseDate(
                            getDeliveryDate(delivery)
                        ),

                    icon: "DR",

                    title:
                        "Delivery",

                    description:
                        getRecordReference(delivery) ||
                        "Delivery activity",

                    time:
                        formatRelativeTime(
                            getDeliveryDate(delivery)
                        )

                });

            });


        activities.sort(
            function (a, b) {

                return (
                    (b.date
                        ? b.date.getTime()
                        : 0) -
                    (a.date
                        ? a.date.getTime()
                        : 0)
                );

            }
        );


        return activities;

    }


    /* =====================================================
       STATUS HELPERS
       ===================================================== */

    function isActiveDelivery(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );

        return [
            "active",
            "in transit",
            "transit",
            "for delivery",
            "out for delivery",
            "pending delivery",
            "ongoing"
        ].includes(status);

    }


    function isPendingInvoice(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        if (
            [
                "pending",
                "for invoice",
                "pending invoice",
                "unbilled",
                "not invoiced"
            ].includes(status)
        ) {
            return true;
        }


        if (
            record &&
            (
                record.invoiceStatus ===
                    "Pending" ||
                record.invoiced === false
            )
        ) {
            return true;
        }


        return false;

    }


    function isDelayedOrder(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        if (
            [
                "delayed",
                "delay",
                "late",
                "overdue"
            ].includes(status)
        ) {
            return true;
        }


        const committed =
            parseDate(
                getAnyValue(
                    record,
                    [
                        "committedDate",
                        "commitmentDate",
                        "dateCommitted",
                        "deliveryCommitment"
                    ]
                )
            );


        if (
            committed &&
            !isCompletedSalesOrder(record)
        ) {

            return (
                startOfDay(committed) <
                startOfDay(new Date())
            );

        }


        return false;

    }


    function isOpenSalesOrder(record) {

        return !(
            isCompletedSalesOrder(record) ||
            isCancelledSalesOrder(record)
        );

    }


    function isCompletedSalesOrder(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        return [
            "completed",
            "complete",
            "closed",
            "delivered",
            "done"
        ].includes(status);

    }


    function isCancelledSalesOrder(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        return [
            "cancelled",
            "canceled",
            "void"
        ].includes(status);

    }


    function isOnTimeDelivery(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        if (
            status === "on time" ||
            status === "ontime" ||
            status === "on-time"
        ) {
            return true;
        }


        const committed =
            parseDate(
                getAnyValue(
                    record,
                    [
                        "committedDate",
                        "COMMITTED_DATE",
                        "date_committed",
                        "dateCommitted",
                        "committed",
                        "commitmentDate"
                    ]
                )
            );


        const actual =
            parseDate(
                getAnyValue(
                    record,
                    [
                        "actualDate",
                        "ACTUAL_DATE",
                        "actual_date",
                        "dateDelivered",
                        "deliveredDate",
                        "deliveryDate"
                    ]
                )
            );


        if (
            committed &&
            actual
        ) {

            return (
                startOfDay(actual) <=
                startOfDay(committed)
            );

        }


        return false;

    }


    function isDelayedDelivery(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        if (
            [
                "delayed",
                "delay",
                "late",
                "overdue"
            ].includes(status)
        ) {
            return true;
        }


        return false;

    }


    function isDeliveredRecord(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        return [
            "delivered",
            "completed",
            "complete",
            "closed",
            "done"
        ].includes(status) ||
        Boolean(
            getAnyValue(
                record,
                [
                    "dateDelivered",
                    "deliveredDate",
                    "actualDate"
                ]
            )
        );

    }


    /* =====================================================
       FLEET HELPERS
       ===================================================== */

    function isActiveVehicle(record) {

        return !isInactiveVehicle(record);

    }


    function isAvailableVehicle(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        return [
            "available",
            "ready",
            "idle",
            "active"
        ].includes(status);

    }


    function isOnDeliveryVehicle(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        return [
            "on delivery",
            "delivery",
            "in transit",
            "transit",
            "dispatched"
        ].includes(status);

    }


    function isMaintenanceVehicle(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        return [
            "maintenance",
            "under maintenance",
            "repair",
            "under repair"
        ].includes(status);

    }


    function isInactiveVehicle(record) {

        const status =
            normalizeStatus(
                getStatus(record)
            );


        return [
            "inactive",
            "retired",
            "decommissioned"
        ].includes(status);

    }


    /* =====================================================
       FINANCE HELPERS
       ===================================================== */

    function calculateOutstandingPayment(
        invoices,
        payments
    ) {

        const invoiced =
            invoices.reduce(
                function (sum, invoice) {

                    return (
                        sum +
                        getRecordAmount(invoice)
                    );

                },
                0
            );


        const paid =
            payments.reduce(
                function (sum, payment) {

                    return (
                        sum +
                        getRecordAmount(payment)
                    );

                },
                0
            );


        return Math.max(
            0,
            invoiced - paid
        );

    }


    function getRecordAmount(record) {

        if (!record) {
            return 0;
        }


        const possibleFields = [

            "amount",

            "totalAmount",

            "grandTotal",

            "netAmount",

            "invoiceAmount",

            "paymentAmount",
            "AMOUNT",
            "total",
            "TOTAL",
            "totalValue",

            "orderValue",

            "salesOrderValue",
            "GRAND_TOTAL",
            "TOTAL_SALES",
            "AMOUNT_DUE",
            "FINAL_AMOUNT_DUE",
            "CURRENT_PAYMENT",
            "TOTAL_PAID",
            "SO_TOTAL",
            "DR_TOTAL",
            "DR_AMOUNT",
            "NET_OF_VAT"

        ];


        for (
            let i = 0;
            i < possibleFields.length;
            i++
        ) {

            const value =
                parseMoney(
                    record[
                        possibleFields[i]
                    ]
                );


            if (
                !isNaN(value) &&
                value !== 0
            ) {
                return value;
            }

        }


        return 0;

    }


    /* =====================================================
       DELIVERY LEAD TIME
       ===================================================== */

    function calculateAverageLeadTime(
        records
    ) {

        const leadTimes = [];


        records.forEach(function (record) {

            const transfer =
                parseDate(
                    getAnyValue(
                        record,
                        [
                            "dateTransfer",
                            "DATE_TRANSFER",
                            "date_transfer",
                            "DATE_OF_TRANSFER",
                            "transferDate",
                            "dateTransferred"
                        ]
                    )
                );


            const delivered =
                parseDate(
                    getAnyValue(
                        record,
                        [
                            "dateDelivered",
                            "DATE_DELIVERED",
                            "date_delivered",
                            "deliveredDate",
                            "actualDate",
                            "ACTUAL_DATE",
                            "actual_date"
                        ]
                    )
                );


            if (
                transfer &&
                delivered
            ) {

                const diff =
                    Math.round(
                        (
                            startOfDay(
                                delivered
                            ).getTime() -
                            startOfDay(
                                transfer
                            ).getTime()
                        ) /
                        86400000
                    );


                if (diff >= 0) {
                    leadTimes.push(diff);
                }

            }

        });


        if (
            leadTimes.length === 0
        ) {
            return 0;
        }


        const total =
            leadTimes.reduce(
                function (sum, value) {
                    return sum + value;
                },
                0
            );


        return Math.round(
            total / leadTimes.length
        );

    }


    /* =====================================================
       DATE HELPERS
       ===================================================== */

    function getSalesOrderDate(record) {

        return getAnyValue(
            record,
            [
                "date",
                "DATE",
                "soDate",
                "salesOrderDate",
                "dateCreation",
                "DATE_CREATION",
                "createdDate",
                "createdAt",
                "CREATED_AT"
            ]
        );

    }


    function getDeliveryDate(record) {

        return getAnyValue(
            record,
            [
                "dateDelivered",
                "DATE_DELIVERED",
                "date_delivered",
                "deliveredDate",
                "actualDate",
                "ACTUAL_DATE",
                "actual_date",
                "date",
                "DATE",
                "deliveryDate",
                "createdDate",
                "DATE_TRANSFER",
                "DATE_OF_TRANSFER"
            ]
        );

    }


    function getPaymentDate(record) {

        return getAnyValue(
            record,
            [
                "paymentDate",
                "PAYMENT_DATE",
                "date",
                "DATE",
                "createdDate",
                "createdAt",
                "CREATED_AT"
            ]
        );

    }


    function parseDate(value) {

        if (!value) {
            return null;
        }


        if (
            value instanceof Date
        ) {
            return isNaN(value.getTime())
                ? null
                : value;
        }


        const date =
            new Date(value);


        if (
            isNaN(date.getTime())
        ) {
            return null;
        }


        return date;

    }


    function startOfDay(date) {

        const result =
            new Date(date);


        result.setHours(
            0,
            0,
            0,
            0
        );


        return result;

    }


    function countToday(
        records,
        dateGetter
    ) {

        const today =
            startOfDay(
                new Date()
            );


        return records.filter(
            function (record) {

                const date =
                    parseDate(
                        dateGetter(record)
                    );


                return (
                    date &&
                    startOfDay(date).getTime() ===
                    today.getTime()
                );

            }
        ).length;

    }


    function countCurrentMonth(
        records,
        dateGetter
    ) {

        const now =
            new Date();


        return records.filter(
            function (record) {

                const date =
                    parseDate(
                        dateGetter(record)
                    );


                if (!date) {
                    return false;
                }


                return (
                    date.getFullYear() ===
                        now.getFullYear() &&
                    date.getMonth() ===
                        now.getMonth()
                );

            }
        ).length;

    }


    /* =====================================================
       GENERAL HELPERS
       ===================================================== */

    function getStatus(record) {

        return getAnyValue(
            record,
            [
                "status",
                "Status",
                "orderStatus",
                "deliveryStatus",
                "delivery_status",
                "DELIVERY_STATUS",
                "invoiceStatus",
                "invoice_status",
                "paymentStatus",
                "payment_status",
                "vehicleStatus",
                "vehicle_status"
            ]
        );

    }


    function getRecordReference(record) {

        return getAnyValue(
            record,
            [
                "soNumber",
                "soNo",
                "salesOrderNumber",
                "SO",
                "invoiceNumber",
                "invoiceNo",
                "drNumber",
                "drNo",
                "reference",
                "referenceNo",
                "vehicleNumber",
                "plateNumber"
            ]
        ) || "";

    }


    function getAnyValue(record, fields) {
        return getDashboardField(record, fields);
    }


    function normalizeStatus(value) {

        return String(
            value || ""
        )
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " ");

    }


    function parseMoney(value) {

        if (
            value === null ||
            value === undefined ||
            value === ""
        ) {
            return 0;
        }


        if (
            typeof value === "number"
        ) {
            return isFinite(value)
                ? value
                : 0;
        }


        const cleaned =
            String(value)
                .replace(/₱/g, "")
                .replace(/,/g, "")
                .replace(/[^\d.-]/g, "");


        const number =
            parseFloat(cleaned);


        return isFinite(number)
            ? number
            : 0;

    }


    function formatCurrency(value) {

        const number =
            Number(value) || 0;


        return "₱" +
            number.toLocaleString(
                "en-PH",
                {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                }
            );

    }


    function formatNumber(value) {

        return (
            Number(value) || 0
        ).toLocaleString(
            "en-PH"
        );

    }


    function formatRelativeTime(value) {

        const date =
            parseDate(value);


        if (!date) {
            return "—";
        }


        const diff =
            Date.now() -
            date.getTime();


        const minutes =
            Math.floor(
                diff / 60000
            );


        if (minutes < 1) {
            return "Just now";
        }


        if (minutes < 60) {
            return minutes + "m ago";
        }


        const hours =
            Math.floor(
                minutes / 60
            );


        if (hours < 24) {
            return hours + "h ago";
        }


        const days =
            Math.floor(
                hours / 24
            );


        if (days < 7) {
            return days + "d ago";
        }


        return date.toLocaleDateString(
            "en-PH",
            {
                month: "short",
                day: "numeric"
            }
        );

    }


    function sortByNewest(
        getter
    ) {

        return function (a, b) {

            const dateA =
                parseDate(
                    getter(a)
                );

            const dateB =
                parseDate(
                    getter(b)
                );


            return (
                (dateB
                    ? dateB.getTime()
                    : 0) -
                (dateA
                    ? dateA.getTime()
                    : 0)
            );

        };

    }


    function setText(
        id,
        value
    ) {

        const element =
            document.getElementById(id);


        if (element) {
            element.textContent =
                value;
        }

    }


    function updateDashboardDate() {

        const element =
            document.getElementById(
                "dashboardDate"
            );


        if (!element) {
            return;
        }


        const now =
            new Date();


        element.textContent =
            now.toLocaleDateString(
                "en-PH",
                {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric"
                }
            );

    }


    function escapeHtml(value) {

        return String(
            value ?? ""
        )
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

    }


    /* =====================================================
       QUICK ACTIONS
       ===================================================== */

    function handleQuickAction(
        action
    ) {

        switch (action) {

            case "sales":
                navigateToMainPage(
                    "sales"
                );
                break;


            case "delivery":
                navigateToMainPage(
                    "delivery"
                );
                break;


            case "invoice":
                navigateToMainPage(
                    "invoice"
                );
                break;


            case "payment":
                navigateToMainPage(
                    "payment"
                );
                break;

        }

    }


    function navigateToMainPage(
        page
    ) {

        try {

            if (
                window.parent &&
                window.parent !== window &&
                typeof window.parent.showPage ===
                    "function"
            ) {

                window.parent.showPage(
                    page,
                    null
                );

                return;

            }

        } catch (error) {

            console.warn(
                "Dashboard navigation error:",
                error
            );

        }

    }


})();
