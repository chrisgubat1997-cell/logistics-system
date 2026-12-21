/* =========================================================
   LOGIS-TECH SYSTEM
   ROLE-BASED MENU AND ACTION PERMISSIONS
   VERSION: 20261110-role-matrix05

   UI convenience only. Apps Script must enforce the same permissions
   on every create/update/cancel/post operation.
========================================================= */
(function () {
    "use strict";

    const ROLE_ACCESS = {
        sales: ["ADMIN", "SALES"],
        jo: ["ADMIN", "PRODUCTION", "PRODUCTION STAFF"],
        delivery: ["ADMIN", "LOGISTICS"],
        invoice: ["ADMIN", "FINANCE", "PAYMENT"],
        payment: ["ADMIN", "PAYMENT"]
    };

    const ROLE_MENU_ACCESS = {
        fleetAnalytics: ["ADMIN", "LOGISTICS"],
        fleetDataEntry: ["ADMIN", "LOGISTICS"],
        revolvingFund: ["ADMIN", "LOGISTICS"],
        plantMonitoring: ["ADMIN", "PRODUCTION", "PRODUCTION STAFF", "PRODUCTION TL", "TL WIRING", "TL BUSBARRING", "TL QC", "TL FINAL ASSEMBLY", "TL POWDER COATING", "TL FABRICATION", "TL MACHINES", "SALES", "LOGISTICS", "FINANCE", "PAYMENT", "ACCOUNTING"]
    };

    const ROOTS = [
        { selector: ".sales-order-module, #salesOrderPage, #salesModule", section: "sales" },
        { selector: "#joRegisterModule, .jo-register-module", section: "jo" },
        { selector: ".delivery-module, #deliveryModule", section: "delivery" },
        { selector: ".invoicing-container, #invoicingModule, #invoiceModule", section: "invoice" },
        { selector: ".payment-module, #paymentModule", section: "payment" }
    ];

    const ACTION_WORDS = /(^|\b)(edit|update|cancel|delete|remove|void|post|save|create|prepare|add|submit|approve|reject|issue|record|assign)(\b|$)/i;
    const SAFE_WORDS = /(^|\b)(view|details|refresh|search|filter|clear|back|close|print|download|preview|sort|export)(\b|$)/i;

    function currentRole() {
        try {
            const saved = JSON.parse(localStorage.getItem("logitechUser") || "{}");
            const account = saved.account || saved.user || saved.profile || saved;
            const actualRole = String(
                account.role || account.ROLE || account.accountType ||
                account.account_type || account.accounttype || account.type || ""
            ).trim().toUpperCase();
            return actualRole === 'ADMIN' && typeof window.logitechGetEffectiveRole === 'function'
                ? window.logitechGetEffectiveRole()
                : actualRole;
        } catch (error) {
            return "";
        }
    }

    function isProductionTLRole(role) { return role === "PRODUCTION TL" || role === "PRODUCTION" || /^TL (WIRING|BUSBARRING|QC|FINAL ASSEMBLY|POWDER COATING|FABRICATION|MACHINES)$/.test(role); }
    function roleMatches(allowedRoles, role) {
        const normalized = String(role || "").toUpperCase().trim();
        const roleParts = normalized.split(/[\\/|,;]+/).map(function (part) {
            return part.trim();
        }).filter(Boolean);
        return allowedRoles.includes(normalized) ||
            roleParts.some(function (part) { return allowedRoles.includes(part); });
    }
    function getActionText(element) {
        return [
            element.innerText,
            element.value,
            element.getAttribute("aria-label"),
            element.getAttribute("title"),
            element.id,
            typeof element.className === "string" ? element.className : "",
            element.getAttribute("onclick")
        ].filter(Boolean).join(" ").replace(/[_-]+/g, " ");
    }

    function isMutationControl(element) {
        if (element.closest("[data-role-visibility-ignore='true']")) return false;
        if (element.matches("input[type='search'], input[type='text'], select")) return false;
        const visibleLabel = String(element.innerText || element.value || "").trim();
        const fullLabel = getActionText(element);
        const isNewCustomerAction = /\b(new\s+customer|add\s+customer|create\s+customer)\b/i.test(fullLabel);
        if (!ACTION_WORDS.test(fullLabel) && !isNewCustomerAction) return false;
        if (SAFE_WORDS.test(visibleLabel) &&
            !/(edit|update|cancel|delete|remove|void|post|save|create|prepare|add|submit|approve|reject|issue|record|assign)/i.test(visibleLabel)) {
            return false;
        }
        return true;
    }

    function applyToRoot(root, section, role) {
        const allowed = roleMatches(ROLE_ACCESS[section] || [], role);
        const controls = root.querySelectorAll(
            "button, [role='button'], a.btn, input[type='button'], input[type='submit']"
        );

        controls.forEach(function (control) {
            if (!isMutationControl(control)) return;

            if (!allowed) {
                if (!control.hasAttribute("data-role-original-disabled")) {
                    control.setAttribute("data-role-original-disabled", control.disabled ? "true" : "false");
                }
                control.disabled = true;
                control.setAttribute("aria-disabled", "true");
                control.classList.add("role-action-disabled");
                control.title = control.title || "View only: your account role cannot perform this action.";
                if (control.tagName === "A") {
                    control.setAttribute("tabindex", "-1");
                    control.style.pointerEvents = "none";
                }
            } else if (control.hasAttribute("data-role-original-disabled")) {
                const wasDisabled = control.getAttribute("data-role-original-disabled") === "true";
                control.disabled = wasDisabled;
                if (!wasDisabled) {
                    control.removeAttribute("aria-disabled");
                    control.classList.remove("role-action-disabled");
                    if (control.getAttribute("title") === "View only: your account role cannot perform this action.") {
                        control.removeAttribute("title");
                    }
                }
                control.removeAttribute("data-role-original-disabled");
                if (control.tagName === "A") {
                    control.removeAttribute("tabindex");
                    control.style.pointerEvents = "";
                }
            }
        });
    }

    function setMenuVisibility(selector, visible) {
        document.querySelectorAll(selector).forEach(function (button) {
            if (!button.hasAttribute("data-role-menu-original-display")) {
                button.setAttribute("data-role-menu-original-display", button.style.display || "");
            }
            button.style.display = visible ? (button.getAttribute("data-role-menu-original-display") || "") : "none";
            button.setAttribute("aria-hidden", String(!visible));
        });
    }

    function applySidebarVisibility() {
        const role=currentRole();
        const allowedTL=["messages","plantMonitoring","settings","about","helpFeedback","productionTLPreview"];
        document.querySelectorAll(".sidebar .menu .menu-btn").forEach(function(button){
            if(isProductionTLRole(role)){
                const visible=allowedTL.includes(button.dataset.navPage||"");
                button.style.setProperty("display",visible?"flex":"none","important");
                button.setAttribute("aria-hidden",String(!visible));
            }else{
                button.style.removeProperty("display");
                button.removeAttribute("aria-hidden");
            }
        });
        if(isProductionTLRole(role)){
            const plantLabel=document.querySelector(".sidebar [data-nav-page=\"plantMonitoring\"] .sidebar-item-label");
            const aboutLabel=document.querySelector(".sidebar [data-nav-page=\"about\"] .sidebar-item-label");
            if(plantLabel)plantLabel.textContent="Plant Dashboard";
            if(aboutLabel)aboutLabel.textContent="About System";
            const globalSearch=document.getElementById("globalSOSearchWrap");if(globalSearch)globalSearch.style.display="none";
            const companyContext=document.getElementById("companyContext");if(companyContext)companyContext.style.display="none";
            const companySwitch=document.getElementById("companySwitchButton");if(companySwitch)companySwitch.style.display="none";
        }else{
            const plantLabel=document.querySelector(".sidebar [data-nav-page=\"plantMonitoring\"] .sidebar-item-label");
            const aboutLabel=document.querySelector(".sidebar [data-nav-page=\"about\"] .sidebar-item-label");
            if(plantLabel)plantLabel.textContent="Plant Monitoring";
            if(aboutLabel)aboutLabel.textContent="About LOGIS-TECH";
            const globalSearch=document.getElementById("globalSOSearchWrap");if(globalSearch)globalSearch.style.removeProperty("display");
            const companyContext=document.getElementById("companyContext");if(companyContext)companyContext.style.removeProperty("display");
            const companySwitch=document.getElementById("companySwitchButton");if(companySwitch)companySwitch.style.removeProperty("display");
        }
        document.querySelectorAll(".sidebar .menu .nav-group").forEach(function(group){
            if(isProductionTLRole(role)){
                const visible=Array.from(group.querySelectorAll(".nav-group-item")).some(function(button){return allowedTL.includes(button.dataset.navPage||"");});
                group.style.display=visible?"":"none";
            }else group.style.removeProperty("display");
        });
        document.querySelectorAll("[data-messages-menu]").forEach(function(button){
            button.style.setProperty("display","flex","important");
            button.style.setProperty("visibility","visible","important");
            button.style.setProperty("opacity","1","important");
            button.disabled=false;
            button.removeAttribute("aria-hidden");
        });
    }
    function applyRoleActionVisibility() {
        const role = currentRole();
        if (!role) return;

        applySidebarVisibility();
        if(isProductionTLRole(role)){
            const active=document.querySelector(".page.active");
            const allowedPages=["messages","plantMonitoring","settings","about","helpFeedback","productionTLPreview"];
            if(!active||!allowedPages.includes(active.id)){
                const workspaceButton=document.querySelector('.sidebar [data-nav-page="productionTLPreview"]');
                if(typeof window.showPage==="function")window.showPage("productionTLPreview",workspaceButton||null);
            }
        }
        ROOTS.forEach(function (entry) {
            document.querySelectorAll(entry.selector).forEach(function (root) {
                applyToRoot(root, entry.section, role);
            });
        });

        // JO Register renders its table rows dynamically. Apply the same rule
        // to its action buttons, while keeping search, refresh and filters active.
        const joRoot = document.getElementById("joRegisterModule");
        if (joRoot) applyToRoot(joRoot, "jo", role);
    }

    let queued = false;
    function scheduleApply() {
        if (queued) return;
        queued = true;
        window.setTimeout(function () {
            queued = false;
            applyRoleActionVisibility();
        }, 0);
    }

    document.addEventListener("DOMContentLoaded", scheduleApply);
    const observer = new MutationObserver(scheduleApply);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener("storage", scheduleApply);
    window.addEventListener("logitech:role-preview-changed", scheduleApply);
    window.addEventListener("pageshow", scheduleApply);
    window.addEventListener("focus", scheduleApply);
    scheduleApply();
})();