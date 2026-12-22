function getLogisTechSessionAccount() {
    try {
        const account = JSON.parse(localStorage.getItem("logitechUser") || "{}");
        return account && typeof account === "object" ? account : {};
    } catch (error) {
        return {};
    }
}

function getLogisTechCurrentRole() {
    try {
        const saved = JSON.parse(localStorage.getItem("logitechUser") || "{}");
        const account = saved.account || saved.user || saved;
        return String(account.role || account.ROLE || account.accountType || account.account_type || account.accounttype || account.type || "").trim().toUpperCase();
    } catch (error) { return ""; }
}

function canCreateSalesOrderByRole() {
    return ["ADMIN", "SALES"].includes(getLogisTechCurrentRole());
}
function enforceCreateSalesOrderRole() {
    if (!canCreateSalesOrderByRole()) {
        alert("Access denied. Only ADMIN and SALES roles can create Sales Orders.");
        window.location.replace("../index.html");
        return false;
    }
    return true;
}

/* =========================================================
   LOGIS-TECH SYSTEM
   CREATE SALES ORDER
   GOOGLE APPS SCRIPT API
   VERSION: 20261008-01
========================================================= */


/* =========================================================
   API CONFIG
========================================================= */

const CREATE_SO_API_URL =
    "https://script.google.com/macros/s/AKfycbyC7CzJL5zRf607d9q_ru93UeAoeeZqkBZMDpKo-XQzKBrS6KKXRFQYMY7c8O9o9lrX/exec";


/* =========================================================
   GLOBAL VARIABLES
========================================================= */

const VAT_RATE = 0.12;

let soItemCount = 0;

let soCreateFiles = [];

let isSavingSO = false;

let soCustomers = [];


/* =========================================================
   API REQUEST
========================================================= */

async function createSOAPI(action, data = {}) {

    try {

        console.log("=================================");
        console.log("CREATE SO API REQUEST");
        console.log("ACTION:", action);
        console.log("DATA:", data);
        console.log("=================================");


        const response =
            await fetch(
                CREATE_SO_API_URL,
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "text/plain;charset=utf-8"
                    },

                    body: JSON.stringify({

                        action:
                            action,

                        data: Object.assign({}, data || {}, {
                            sessionToken:
                                (data && data.sessionToken) ||
                                getLogisTechSessionAccount().sessionToken ||
                                getLogisTechSessionAccount().session_token ||
                                ""
                        })

                    })
                }
            );


        const responseText =
            await response.text();


        console.log(
            "CREATE SO API STATUS:",
            response.status
        );

        console.log(
            "CREATE SO API RESPONSE:",
            responseText
        );


        if (!response.ok) {

            throw new Error(
                "API request failed: " +
                response.status
            );

        }


        let result;


        try {

            result =
                JSON.parse(
                    responseText
                );

        } catch (jsonError) {

            console.error(
                "INVALID JSON RESPONSE:",
                responseText
            );

            throw new Error(
                "Invalid response from LOGIS-TECH API."
            );

        }


        return result;


    } catch (error) {

        console.error(
            "CREATE SO API ERROR:",
            error
        );


        alert(
            "Hindi makakonekta sa LOGIS-TECH database.\n\n" +
            "Check ang Google Apps Script Web App URL."
        );


        return {

            success:
                false,

            message:
                error.message,

            error:
                error.message

        };

    }

}


/* =========================================================
   PAGE INITIALIZATION
========================================================= */

document.addEventListener(
    "DOMContentLoaded",
    function() {

        console.log("=================================");
        console.log("LOGIS-TECH CREATE SALES ORDER");
        console.log("VERSION: 20261008-01");
        console.log("=================================");

        initializeCreateSO();

    }
);


/* =========================================================
   INITIALIZE CREATE SO
========================================================= */

async function initializeCreateSO() {

    if (!enforceCreateSalesOrderRole()) return;
    setCreateSODate();

    await loadCustomers();

    setupCreateSOFileSection();

    calculateSOTotals();
    if (window.LogisTechDrafts) window.LogisTechDrafts.mount({module:"SALES_ORDER",api:createSOAPI,root:document.querySelector(".create-so-container")});
}

// Expose initializer for the in-app modal, loaded after DOMContentLoaded.
window.initializeCreateSO = initializeCreateSO;


/* =========================================================
   LOAD CUSTOMERS
========================================================= */

async function loadCustomers() {

    const searchInput =
        document.getElementById(
            "customerSelect"
        );


    const suggestions =
        document.getElementById(
            "customerSuggestions"
        );


    if (!searchInput) {

        console.warn(
            "customerSelect not found."
        );

        return;

    }


    if (!suggestions) {

        console.warn(
            "customerSuggestions not found."
        );

        return;

    }


    searchInput.value =
        "Loading customers...";

    searchInput.disabled =
        true;


    let result = null;

    if (navigator.onLine) {
        try {
            result = await createSOAPI("getCustomers");
        } catch (error) {
            console.warn("Online customer lookup failed; trying local cache.", error);
        }
    }

    if (!result || !result.success) {
        try {
            const cachedCustomers = window.LogisTechCache &&
                typeof window.LogisTechCache.getCustomers === "function"
                    ? await window.LogisTechCache.getCustomers()
                    : [];
            if (Array.isArray(cachedCustomers) && cachedCustomers.length > 0) {
                result = { success: true, customers: cachedCustomers, source: "local-cache" };
                console.info("Using cached customer directory for offline Sales Order entry.");
            }
        } catch (cacheError) {
            console.warn("Unable to read cached customers:", cacheError);
        }
    }

    searchInput.disabled = false;

    if (!result || !result.success) {
        console.error("FAILED TO LOAD CUSTOMERS:", result);
        searchInput.value = "";
        searchInput.placeholder = "No cached customer list available";
        alert("Customer list is not available offline on this device. Connect to the internet and open the Sales Order module once to download the latest customer list.");
        return;
    }

    soCustomers =
        Array.isArray(result.customers)
            ? result.customers
            : (Array.isArray(result.data) ? result.data : []);


    console.log(
        "CUSTOMERS LOADED:",
        soCustomers
    );


    searchInput.value =
        "";

    searchInput.placeholder =
        "Search Customer ID...";


    setupCustomerSearch();

}


/* =========================================================
   CUSTOMER SEARCH
========================================================= */

function setupCustomerSearch() {

    const searchInput =
        document.getElementById(
            "customerSelect"
        );


    const suggestions =
        document.getElementById(
            "customerSuggestions"
        );


    if (
        !searchInput ||
        !suggestions
    ) {

        console.warn(
            "Customer search elements not found."
        );

        return;

    }


    /*
     * Prevent duplicate event listeners.
     */

    if (
        searchInput.dataset.searchReady ===
        "true"
    ) {

        return;

    }


    searchInput.dataset.searchReady =
        "true";


    /* =====================================================
       SEARCH WHILE TYPING
    ===================================================== */

    searchInput.addEventListener(
        "input",
        function() {

            const keyword =
                this.value
                    .trim()
                    .toLowerCase();


            const hiddenCustomerId =
                document.getElementById(
                    "customerId"
                );


            /*
             * User is typing again.
             * Clear previous selected customer.
             */

            if (hiddenCustomerId) {

                hiddenCustomerId.value =
                    "";

            }


            /*
             * Reset customer details.
             */

            clearCustomerDetailsOnly();


            if (!keyword) {

                suggestions.innerHTML =
                    "";

                suggestions.style.display =
                    "none";

                return;

            }


            /*
             * CUSTOMER ID SEARCH ONLY
             */

           const matches =
    soCustomers.filter(
        function(customer) {

            const customerId =
                getCustomerField(
                    customer,
                    "CUSTOMER_ID"
                ).toLowerCase();

            const clientName =
                getCustomerField(
                    customer,
                    "CLIENT_NAME"
                ).toLowerCase();

            return (
                customerId.includes(keyword) ||
                clientName.includes(keyword)
            );

        }
    );


            renderCustomerSuggestions(
                matches
            );

        }
    );


    /* =====================================================
       SHOW SUGGESTIONS ON FOCUS
    ===================================================== */

    searchInput.addEventListener(
        "focus",
        function() {

            const keyword =
                this.value
                    .trim()
                    .toLowerCase();


            if (!keyword) {

                renderCustomerSuggestions(
                    soCustomers
                );

            }

        }
    );


    /* =====================================================
       HIDE SUGGESTIONS OUTSIDE
    ===================================================== */

    document.addEventListener(
        "click",
        function(event) {

            if (
                !event.target.closest(
                    ".customer-autocomplete"
                )
            ) {

                suggestions.style.display =
                    "none";

            }

        }
    );

}


/* =========================================================
   RENDER CUSTOMER SUGGESTIONS
========================================================= */

function renderCustomerSuggestions(
    customers
) {

    const suggestions =
        document.getElementById(
            "customerSuggestions"
        );


    if (!suggestions) {

        return;

    }


    suggestions.innerHTML =
        "";


    if (
        !customers ||
        customers.length === 0
    ) {

        suggestions.innerHTML = `

            <div class="customer-no-result">

                No Customer ID found.

            </div>

        `;


        suggestions.style.display =
            "block";


        return;

    }


    customers
        .slice(0, 20)
        .forEach(
            function(customer) {

                const customerId =
                    getCustomerField(
                        customer,
                        "CUSTOMER_ID"
                    );


                const clientName =
                    getCustomerField(
                        customer,
                        "CLIENT_NAME"
                    );


                if (!customerId) {

                    return;

                }


                const item =
                    document.createElement(
                        "div"
                    );


                item.className =
                    "customer-suggestion";


                item.innerHTML = `

                    <div class="customer-suggestion-id">

                        ${escapeHTML(
                            customerId
                        )}

                    </div>

                    <div class="customer-suggestion-name">

                        ${escapeHTML(
                            clientName
                        )}

                    </div>

                `;


                item.addEventListener(
                    "click",
                    function(event) {

                        event.preventDefault();

                        event.stopPropagation();

                        selectCustomer(
                            customer
                        );

                    }
                );


                suggestions.appendChild(
                    item
                );

            }
        );


    suggestions.style.display =
        "block";

}


/* =========================================================
   SELECT CUSTOMER
========================================================= */

function selectCustomer(
    customer
) {

    if (!customer) {

        return;

    }


    const customerId =
        getCustomerField(
            customer,
            "CUSTOMER_ID"
        );


    if (!customerId) {

        return;

    }


    const searchInput =
        document.getElementById(
            "customerSelect"
        );


    const hiddenCustomerId =
        document.getElementById(
            "customerId"
        );


    const suggestions =
        document.getElementById(
            "customerSuggestions"
        );


    /*
     * Display Customer ID.
     */

    if (searchInput) {

        searchInput.value =
            customerId;

    }


    /*
     * Store Customer ID.
     */

    if (hiddenCustomerId) {

        hiddenCustomerId.value =
            customerId;

    }


    /*
     * Hide suggestions.
     */

    if (suggestions) {

        suggestions.innerHTML =
            "";

        suggestions.style.display =
            "none";

    }


    /*
     * Fill customer information.
     */

    handleCustomerSelection(
        customerId
    );

}


/* =========================================================
   HANDLE CUSTOMER SELECTION
========================================================= */

function handleCustomerSelection(
    customerId
) {

    const hiddenCustomerId =
        document.getElementById(
            "customerId"
        );


    const customerIdValue =
        document.getElementById(
            "customerIdValue"
        );


    if (!customerId) {

        clearCustomerFields();

        return;

    }


    const customer =
        soCustomers.find(
            function(item) {

                return (
                    getCustomerField(
                        item,
                        "CUSTOMER_ID"
                    ) === customerId
                );

            }
        );


    if (!customer) {

        console.warn(
            "Customer not found:",
            customerId
        );

        clearCustomerFields();

        return;

    }


    const clientName =
        getCustomerField(
            customer,
            "CLIENT_NAME"
        );


    const attention =
        getCustomerField(
            customer,
            "ATTENTION"
        );


    const tin =
        getCustomerField(
            customer,
            "TIN"
        );


    const billingAddress =
        getCustomerField(
            customer,
            "BILLING_ADDRESS"
        );


    const deliveryAddress =
        getCustomerField(
            customer,
            "DELIVERY_ADDRESS"
        );


    const contactNumber =
        getCustomerField(
            customer,
            "CONTACT_NUMBER"
        );


    const email =
        getCustomerField(
            customer,
            "EMAIL"
        );


    if (hiddenCustomerId) {

        hiddenCustomerId.value =
            customerId;

    }


    if (customerIdValue) {

        customerIdValue.textContent =
            customerId;

    }


    setInputValue(
        "clientName",
        clientName
    );


    setInputValue(
        "attention",
        attention
    );


    setInputValue(
        "tinNumber",
        tin
    );


    setInputValue(
        "billingAddress",
        billingAddress
    );


    setInputValue(
        "deliveryAddress",
        deliveryAddress
    );


    setInputValue(
        "contactNumber",
        contactNumber
    );


    setInputValue(
        "customerEmail",
        email
    );

    updateGPISalesOrderField(clientName);

    console.log(
        "CUSTOMER SELECTED:",
        customer
    );

}


/* =========================================================
   GREENLIGHT INTERCOMPANY SO FIELD
========================================================= */
function updateGPISalesOrderField(clientName) {
    const wrapper = document.getElementById("gpiSalesOrderGroup");
    const input = document.getElementById("gpiSalesOrderNumber");
    if (!wrapper || !input) return;

    const isGreenlightCustomer =
        String(clientName || "").trim().toUpperCase() === "GREENLIGHT POWER INC.";

    wrapper.hidden = !isGreenlightCustomer;
    wrapper.style.display = isGreenlightCustomer ? "" : "none";
    input.required = isGreenlightCustomer;

    if (!isGreenlightCustomer) input.value = "";
}


/* =========================================================
   GET CUSTOMER FIELD
========================================================= */

function getCustomerField(
    customer,
    field
) {

    if (!customer) {

        return "";

    }


    const variants = [

        field,

        field.toLowerCase(),

        field
            .toLowerCase()
            .replace(
                /_([a-z])/g,
                function(match, letter) {

                    return letter.toUpperCase();

                }
            )

    ];


    for (
        let i = 0;
        i < variants.length;
        i++
    ) {

        const key =
            variants[i];


        if (
            customer[key] !== undefined &&
            customer[key] !== null
        ) {

            return String(
                customer[key]
            ).trim();

        }

    }


    return "";

}


/* =========================================================
   SET INPUT VALUE
========================================================= */

function setInputValue(
    id,
    value
) {

    const element =
        document.getElementById(
            id
        );


    if (!element) {

        return;

    }


    element.value =
        value || "";

}


/* =========================================================
   CLEAR CUSTOMER DETAILS ONLY
========================================================= */

function clearCustomerDetailsOnly() {

    updateGPISalesOrderField("");

    setInputValue(
        "clientName",
        ""
    );


    setInputValue(
        "attention",
        ""
    );


    setInputValue(
        "tinNumber",
        ""
    );


    setInputValue(
        "billingAddress",
        ""
    );


    setInputValue(
        "deliveryAddress",
        ""
    );


    setInputValue(
        "contactNumber",
        ""
    );


    setInputValue(
        "customerEmail",
        ""
    );


    const customerIdValue =
        document.getElementById(
            "customerIdValue"
        );


    if (customerIdValue) {

        customerIdValue.textContent =
            "—";

    }

}


/* =========================================================
   CLEAR CUSTOMER FIELDS
========================================================= */

function clearCustomerFields() {

    setInputValue(
        "customerId",
        ""
    );


    const customerIdValue =
        document.getElementById(
            "customerIdValue"
        );


    if (customerIdValue) {

        customerIdValue.textContent =
            "—";

    }


    clearCustomerDetailsOnly();

}


/* =========================================================
   SET DATE
========================================================= */

function setCreateSODate() {

    const input =
        document.getElementById(
            "soDate"
        );


    if (!input) {

        return;

    }


    if (!input.value) {

        const now =
            new Date();


        const year =
            now.getFullYear();


        const month =
            String(
                now.getMonth() + 1
            ).padStart(
                2,
                "0"
            );


        const day =
            String(
                now.getDate()
            ).padStart(
                2,
                "0"
            );


        input.value =
            `${year}-${month}-${day}`;

    }

}


/* =========================================================
   GENERATE SO NUMBER
========================================================= */

/* =========================================================
   SO NUMBER
   Manual entry only. No automatic numbering.
========================================================= */

function generateSONumber() {
    const input = document.getElementById("soNumber");
    if (input) {
        input.value = "";
    }
}


/* =========================================================
   ADD SO ITEM
========================================================= */

function addSOItem() {

    const tbody =
        document.getElementById(
            "soItemsBody"
        );


    if (!tbody) {

        return;

    }


    soItemCount++;


    const row =
        document.createElement(
            "tr"
        );


    row.dataset.itemNumber =
        soItemCount;


    row.innerHTML = `

        <td class="item-number">
            ${soItemCount}
        </td>

        <td>
            <input
                type="text"
                class="so-item-name"
                placeholder="Item name"
            >
        </td>

        <td>
            <input
                type="text"
                class="so-item-description"
                placeholder="Description"
            >
        </td>

        <td>
            <input
                type="number"
                class="so-item-qty"
                value="1"
                min="0"
                step="1"
                oninput="calculateSOItemTotal(this)"
            >
        </td>

        <td>
            <input
                type="text"
                class="so-item-unit"
                placeholder="Unit"
            >
        </td>

        <td>
            <input
                type="number"
                class="so-item-amount"
                value="0"
                min="0"
                step="0.01"
                oninput="calculateSOItemTotal(this)"
            >
        </td>

        <td class="so-item-total">
            0.00
        </td>

        <td>

            <button
                type="button"
                onclick="deleteSOItem(this)"
            >
                DELETE
            </button>

        </td>

    `;


    tbody.appendChild(
        row
    );


    calculateSOTotals();

}


/* =========================================================
   CALCULATE ITEM TOTAL
========================================================= */

function calculateSOItemTotal(input) {

    const row =
        input.closest("tr");


    if (!row) {

        return;

    }


    const qtyInput =
        row.querySelector(
            ".so-item-qty"
        );


    const amountInput =
        row.querySelector(
            ".so-item-amount"
        );


    const totalCell =
        row.querySelector(
            ".so-item-total"
        );


    const qty =
        Number(
            qtyInput
                ? qtyInput.value
                : 0
        );


    const amount =
        Number(
            amountInput
                ? amountInput.value
                : 0
        );


    const total =
        qty * amount;


    if (totalCell) {

        totalCell.textContent =
            formatMoney(
                total
            );

    }


    calculateSOTotals();

}


/* =========================================================
   HANDLE UNIT CHANGE
========================================================= */

function handleUnitChange() {

    calculateSOTotals();

}


/* =========================================================
   DELETE SO ITEM
========================================================= */

function deleteSOItem(button) {

    const row =
        button.closest("tr");


    if (row) {

        row.remove();

    }


    renumberSOItems();

    calculateSOTotals();

}


/* =========================================================
   RENUMBER SO ITEMS
========================================================= */

function renumberSOItems() {

    const tbody =
        document.getElementById(
            "soItemsBody"
        );


    if (!tbody) {

        return;

    }


    const rows =
        tbody.querySelectorAll(
            "tr"
        );


    rows.forEach(
        function(row, index) {

            const numberCell =
                row.querySelector(
                    ".item-number"
                );


            if (numberCell) {

                numberCell.textContent =
                    index + 1;

            }


            row.dataset.itemNumber =
                index + 1;

        }
    );


    soItemCount =
        rows.length;

}


/* =========================================================
   CALCULATE SO TOTALS
========================================================= */

function calculateSOTotals() {

    const tbody =
        document.getElementById(
            "soItemsBody"
        );


    let subtotal =
        0;


    if (tbody) {

        const rows =
            tbody.querySelectorAll(
                "tr"
            );


        rows.forEach(
            function(row) {

                const qtyInput =
                    row.querySelector(
                        ".so-item-qty"
                    );


                const amountInput =
                    row.querySelector(
                        ".so-item-amount"
                    );


                if (
                    !qtyInput ||
                    !amountInput
                ) {

                    return;

                }


                const qty =
                    Number(
                        qtyInput.value ||
                        0
                    );


                const amount =
                    Number(
                        amountInput.value ||
                        0
                    );


                subtotal +=
                    qty * amount;

            }
        );

    }


    const discountInput =
        document.getElementById(
            "soDiscount"
        );


    const discount =
        Number(
            discountInput
                ? discountInput.value
                : 0
        );


    const vatable =
        Math.max(
            0,
            subtotal - discount
        );


    const vatAmount =
        vatable * VAT_RATE;


    const grandTotal =
        vatable + vatAmount;


    setText(
        "soSubtotal",
        formatMoney(
            subtotal
        )
    );


    const discountDisplay =
        document.getElementById(
            "soDiscountDisplay"
        );


    if (discountDisplay) {

        discountDisplay.textContent =
            formatMoney(
                discount
            );

    }


    setText(
        "soVatable",
        formatMoney(
            vatable
        )
    );


    setText(
        "soVAT",
        formatMoney(
            vatAmount
        )
    );


    setText(
        "soGrandTotal",
        formatMoney(
            grandTotal
        )
    );

}


/* =========================================================
   COLLECT ITEMS
========================================================= */

function collectSOItems() {

    const tbody =
        document.getElementById(
            "soItemsBody"
        );


    if (!tbody) {

        return [];

    }


    const rows =
        tbody.querySelectorAll(
            "tr"
        );


    const items =
        [];


    rows.forEach(
        function(row, index) {

            const itemNameInput =
                row.querySelector(
                    ".so-item-name"
                );


            const descriptionInput =
                row.querySelector(
                    ".so-item-description"
                );


            const qtyInput =
                row.querySelector(
                    ".so-item-qty"
                );


            const unitInput =
                row.querySelector(
                    ".so-item-unit"
                );


            const amountInput =
                row.querySelector(
                    ".so-item-amount"
                );


            const itemName =
                itemNameInput
                    ? itemNameInput.value.trim()
                    : "";


            const description =
                descriptionInput
                    ? descriptionInput.value.trim()
                    : "";


            const qty =
                Number(
                    qtyInput
                        ? qtyInput.value
                        : 0
                );


            const unit =
                unitInput
                    ? unitInput.value.trim()
                    : "";


            const amount =
                Number(
                    amountInput
                        ? amountInput.value
                        : 0
                );


            const total =
                qty * amount;


            items.push({

                itemNumber:
                    index + 1,

                itemName:
                    itemName,

                description:
                    description,

                qty:
                    qty,

                unit:
                    unit,

                amount:
                    amount,

                total:
                    total

            });

        }
    );


    return items;

}


/* =========================================================
   SAVE SALES ORDER
========================================================= */

async function saveSO() {

    if (!enforceCreateSalesOrderRole()) return;
    console.log("=================================");
    console.log("SAVE SO FUNCTION VERSION:");
    console.log("20261008-01");
    console.log("=================================");


    if (isSavingSO) {

        console.warn(
            "SAVE SO already in progress."
        );

        return;

    }


    isSavingSO =
        true;


    /* GET FORM VALUES */

    const soNumber =
        String(
            getValue("soNumber") || ""
        ).trim();


    const dateCreation =
        getValue(
            "soDate"
        );


    const requiredDeliveryDate =
        getValue(
            "requiredDeliveryDate"
        ) || "";


    const customerId =
        getValue(
            "customerId"
        );


    const clientName =
        getValue(
            "clientName"
        );


    const attention =
        getValue(
            "attention"
        );


    const billingAddress =
        getValue(
            "billingAddress"
        );


    const deliveryAddress =
        getValue(
            "deliveryAddress"
        );


    const contactNumber =
        getValue(
            "contactNumber"
        );


    const customerEmail =
        getValue(
            "customerEmail"
        );


    const project =
        getValue(
            "project"
        );


    const tin =
        getValue(
            "tinNumber"
        );


    const poNumber =
        getValue(
            "poNumber"
        );


    const terms =
        getValue(
            "terms"
        );


    const se =
        getValue(
            "soSE"
        );
    /* SO NUMBER VALIDATION */

    if (
        !soNumber
    ) {

        alert(
            "SO Number is required.\n\nPlease manually enter the Sales Order Number."
        );


        isSavingSO =
            false;


        focusElement(
            "soNumber"
        );


        return;

    }


    /* CUSTOMER VALIDATION */

    if (!customerId) {

        alert(
            "Please select a Customer ID."
        );


        isSavingSO =
            false;


        focusElement(
            "customerSelect"
        );


        return;

    }


    /* CLIENT VALIDATION */

    if (!clientName) {

        alert(
            "Selected Customer has no Client Name."
        );


        isSavingSO =
            false;


        focusElement(
            "customerSelect"
        );


        return;

    }


    /* GPI SALES ORDER VALIDATION */
    const isGreenlightCustomer =
        String(clientName || "").trim().toUpperCase() === "GREENLIGHT POWER INC.";
    const gpiSalesOrderNumber =
        isGreenlightCustomer ? getValue("gpiSalesOrderNumber").trim() : "";

    if (isGreenlightCustomer && !gpiSalesOrderNumber) {
        alert("Please enter the GPI Sales Order Number for GREENLIGHT POWER INC.");
        isSavingSO = false;
        focusElement("gpiSalesOrderNumber");
        return;
    }

    /* ITEMS */

    const items =
        collectSOItems();


    if (
        items.length === 0
    ) {

        alert(
            "Please add at least one item."
        );


        isSavingSO =
            false;


        return;

    }


    for (
        let i = 0;
        i < items.length;
        i++
    ) {

        if (
            !items[i].itemName
        ) {

            alert(
                "Please enter Item Name on item #" +
                (i + 1)
            );


            isSavingSO =
                false;


            return;

        }


        if (
            Number(
                items[i].qty
            ) <= 0
        ) {

            alert(
                "Quantity must be greater than 0 on item #" +
                (i + 1)
            );


            isSavingSO =
                false;


            return;

        }


        if (
            Number(
                items[i].amount
            ) < 0
        ) {

            alert(
                "Amount cannot be negative on item #" +
                (i + 1)
            );


            isSavingSO =
                false;


            return;

        }

    }


    /* TOTALS */

    let subtotal =
        0;


    items.forEach(
        function(item) {

            subtotal +=
                Number(
                    item.total ||
                    0
                );

        }
    );


    const discount =
        Number(
            getInputValue(
                "soDiscount"
            )
        );


    if (
        discount < 0
    ) {

        alert(
            "Discount cannot be negative."
        );


        isSavingSO =
            false;


        return;

    }


    if (
        discount > subtotal
    ) {

        alert(
            "Discount cannot be greater than subtotal."
        );


        isSavingSO =
            false;


        return;

    }


    const vatable =
        subtotal -
        discount;


    const vatAmount =
        vatable *
        VAT_RATE;


    const grandTotal =
        vatable +
        vatAmount;


    /* BUTTON STATE */

    const saveButton =
        document.querySelector(
            '[onclick="saveSO()"]'
        );


    if (saveButton) {

        saveButton.disabled =
            true;

        saveButton.textContent =
            "SAVING...";

    }


    /* API DATA */

    const data = {

        soNumber:
            soNumber,

        // Every newly created Sales Order starts as ACTIVE.
        status:
            "ACTIVE",

        dateCreation:
            dateCreation,

        requiredDeliveryDate:
            requiredDeliveryDate,

        customerId:
            customerId,

        gpiSalesOrderNumber:
            gpiSalesOrderNumber,

        clientName:
            clientName,

        billingAddress:
            billingAddress,

        attention:
            attention,

        deliveryAddress:
            deliveryAddress,

        contactNumber:
            contactNumber,

        email:
            customerEmail,

        project:
            project,

        tin:
            tin,

        poNumber:
            poNumber,

        terms:
            terms,
        se:
            se,

        salesEngineer:
            se,

        subtotal:
            subtotal,

        discount:
            discount,

        vatable:
            vatable,

        vatRate:
            VAT_RATE,

        vatAmount:
            vatAmount,

        grandTotal:
            grandTotal,

        createdBy:
            getCurrentUser(),

        sessionToken:
            getLogisTechSessionAccount().sessionToken || "",

        userId:
            getLogisTechSessionAccount().userId || "",

        username:
            getLogisTechSessionAccount().username || "",

        items:
            items

    };


    console.log(
        "CREATING SALES ORDER:",
        data
    );


    /* CREATE SALES ORDER
       When offline, save the transaction locally. Attachments are not
       accepted in offline mode because Drive upload requires connectivity. */

    if (!navigator.onLine) {
        if (soCreateFiles.length > 0) {
            alert("You are offline. Please remove the selected PDF attachment(s) before saving this Sales Order offline. The attachments can be uploaded after reconnecting.");
            if (saveButton) {
                saveButton.disabled = false;
                saveButton.textContent = "SAVE SALES ORDER";
            }
            isSavingSO = false;
            return;
        }

        try {
            if (!window.LogisTechOffline || typeof window.LogisTechOffline.enqueueSalesOrder !== "function") {
                throw new Error("Offline queue is not ready. Please refresh the system while connected to the internet.");
            }
            await window.LogisTechOffline.enqueueSalesOrder(data);
            alert("Sales Order " + soNumber + " was saved on this device and added to the Pending Sync queue. It will upload when internet connection returns and you are signed in.");
            clearCreateSOForm();
            isSavingSO = false;
            if (saveButton) {
                saveButton.disabled = false;
                saveButton.textContent = "SAVE SALES ORDER";
            }
            return;
        } catch (offlineError) {
            alert("Unable to save this Sales Order offline: " + offlineError.message);
            isSavingSO = false;
            if (saveButton) {
                saveButton.disabled = false;
                saveButton.textContent = "SAVE SALES ORDER";
            }
            return;
        }
    }

    const result =
        await createSOAPI(
            "createSalesOrder",
            data
        );


    /* RESTORE BUTTON */

    if (saveButton) {

        saveButton.disabled =
            false;

        saveButton.textContent =
            "SAVE SALES ORDER";

    }


    /* API ERROR */

    if (
        !result ||
        !result.success
    ) {

        console.error(
            "CREATE SALES ORDER FAILED:",
            result
        );


        alert(
            result &&
            (
                result.message ||
                result.error
            )
                ? (
                    result.message ||
                    result.error
                )
                : "Failed to save Sales Order."
        );


        isSavingSO =
            false;


        return;

    }


    /* BACKEND RESPONSE */

    const createdSO =
        result.data ||
        {};


    const finalSOId =
        result.soId ||
        createdSO.soId ||
        createdSO.SO_ID ||
        "";


    const finalSONumber =
        result.soNumber ||
        createdSO.soNumber ||
        createdSO.SO_NUMBER ||
        soNumber;


    const finalFolderId =
        result.folderId ||
        createdSO.folderId ||
        "";


    const finalFolderUrl =
        result.folderUrl ||
        createdSO.folderUrl ||
        "";


    console.log(
        "SALES ORDER CREATED SUCCESSFULLY"
    );


    console.log(
        "SO NUMBER:",
        finalSONumber
    );


    console.log(
        "SO ID:",
        finalSOId
    );


    console.log(
        "CUSTOMER ID:",
        customerId
    );


    console.log(
        "FOLDER ID:",
        finalFolderId
    );


    console.log(
        "FOLDER URL:",
        finalFolderUrl
    );


    /* VALIDATE RESPONSE */

    if (!finalSONumber) {

        alert(
            "Sales Order was created, but no SO Number was returned."
        );


        isSavingSO =
            false;


        return;

    }


    /* =====================================================
       UPLOAD FILES
    ===================================================== */

    let uploadErrors =
        [];


    if (
        soCreateFiles.length > 0
    ) {

        for (
            let i = 0;
            i < soCreateFiles.length;
            i++
        ) {

            const file =
                soCreateFiles[i];


            try {

                const base64Data =
                    await fileToBase64(
                        file
                    );


                const uploadData = {

                    soNumber:
                        finalSONumber,

                    soId:
                        finalSOId,

                    fileName:
                        file.name,

                    mimeType:
                        file.type ||
                        "application/pdf",

                    base64:
                        base64Data,

                    base64Data:
                        base64Data,

                    uploadedBy:
                        getCurrentUser(),

                    dateCreation:
                        dateCreation

                };


                const uploadResult =
                    await createSOAPI(
                        "uploadSOFile",
                        uploadData
                    );


                if (
                    !uploadResult ||
                    !uploadResult.success
                ) {

                    uploadErrors.push(

                        file.name +
                        ": " +
                        (
                            uploadResult &&
                            (
                                uploadResult.message ||
                                uploadResult.error
                            )
                                ? (
                                    uploadResult.message ||
                                    uploadResult.error
                                )
                                : "Upload failed."
                        )

                    );

                }

            } catch (error) {

                console.error(
                    "FILE UPLOAD ERROR:",
                    file.name,
                    error
                );


                uploadErrors.push(

                    file.name +
                    ": " +
                    error.message

                );

            }

        }

    }


    /* FINAL SUCCESS MESSAGE */

    const automaticPdfSaved = result.pdfSaved === true;
    const automaticPdfWarning = result.pdfSaved === false
        ? "\n\nWARNING: The Sales Order was saved, but its automatic PDF could not be created. " + (result.pdfError || "Please check Apps Script permissions and try again.")
        : "";

    if (uploadErrors.length > 0) {
        alert("Sales Order " + finalSONumber + " was saved successfully." +
            (automaticPdfSaved ? "\n\nAutomatic Sales Order PDF saved to Google Drive." : automaticPdfWarning) +
            "\n\nSome selected attachments failed to upload:\n" + uploadErrors.join("\n"));
    } else if (soCreateFiles.length > 0) {
        alert("Sales Order " + finalSONumber + " saved successfully." +
            (automaticPdfSaved ? "\n\nAutomatic Sales Order PDF and " + soCreateFiles.length + " attachment(s) saved to Google Drive." : automaticPdfWarning));
    } else {
        alert("Sales Order " + finalSONumber + " saved successfully." +
            (automaticPdfSaved ? "\n\nAutomatic Sales Order PDF saved to Google Drive." : automaticPdfWarning));
    }


    clearCreateSOForm();


    isSavingSO =
        false;


    if (window.__LOGISTECH_CREATE_SO_MODAL__ && typeof window.closeCreateSalesOrderModal === "function") {
        window.closeCreateSalesOrderModal();
        return;
    }
    window.location.href =
        "../index.html";

}


/* =========================================================
   GET CURRENT USER
========================================================= */

function getCurrentUser() {

    const possibleKeys = [

        "currentUser",

        "loggedInUser",

        "userAccount",

        "account",

        "LOGISTECH_USER"

    ];


    for (
        let i = 0;
        i < possibleKeys.length;
        i++
    ) {

        const key =
            possibleKeys[i];


        const value =
            localStorage.getItem(
                key
            );


        if (!value) {

            continue;

        }


        try {

            const parsed =
                JSON.parse(
                    value
                );


            if (
                parsed &&
                typeof parsed === "object"
            ) {

                return (

                    parsed.username ||

                    parsed.fullName ||

                    parsed.name ||

                    ""

                );

            }

        } catch (error) {

            return value;

        }

    }


    return "";

}


/* =========================================================
   CLEAR CREATE SO FORM
========================================================= */

function clearCreateSOForm() {

    const form =
        document.querySelector(
            "form"
        );


    if (form) {

        form.reset();

    }


    const tbody =
        document.getElementById(
            "soItemsBody"
        );


    if (tbody) {

        tbody.innerHTML =
            "";

    }


    soItemCount =
        0;


    soCreateFiles =
        [];


    clearCustomerFields();


    const customerSelect =
        document.getElementById(
            "customerSelect"
        );


    if (customerSelect) {

        customerSelect.value =
            "";

    }


    renderCreateSOFiles();


    calculateSOTotals();

}


/* =========================================================
   CLOSE CREATE SO
========================================================= */

async function closeCreateSO() {

    const confirmed = window.LogisTechModal
        ? await window.LogisTechModal.confirm(
            "Are you sure you want to leave? Unsaved changes will be lost.",
            "Leave Create Sales Order?"
        )
        : confirm("Are you sure you want to leave? Unsaved changes will be lost.");

    if (!confirmed) return;

    if (window.__LOGISTECH_CREATE_SO_MODAL__ && typeof window.closeCreateSalesOrderModal === "function") {
        window.closeCreateSalesOrderModal();
        return;
    }
    window.location.href = "../index.html";

}


/* =========================================================
   FILE TO BASE64
========================================================= */

function fileToBase64(file) {

    return new Promise(
        function(resolve, reject) {

            if (!file) {

                reject(
                    new Error(
                        "No file selected."
                    )
                );

                return;

            }


            const reader =
                new FileReader();


            reader.onload =
                function(event) {

                    try {

                        const result =
                            event.target.result;


                        if (!result) {

                            reject(
                                new Error(
                                    "Failed to read file."
                                )
                            );

                            return;

                        }


                        const parts =
                            String(
                                result
                            ).split(",");


                        const base64Data =
                            parts.length > 1
                                ? parts[1]
                                : "";


                        if (!base64Data) {

                            reject(
                                new Error(
                                    "Failed to convert " +
                                    file.name +
                                    " to Base64."
                                )
                            );

                            return;

                        }


                        resolve(
                            base64Data
                        );


                    } catch (error) {

                        reject(
                            error
                        );

                    }

                };


            reader.onerror =
                function() {

                    reject(
                        new Error(
                            "Unable to read file: " +
                            file.name
                        )
                    );

                };


            reader.readAsDataURL(
                file
            );

        }
    );

}


/* =========================================================
   FILE SECTION
========================================================= */

function setupCreateSOFileSection() {

    const input =
        document.getElementById(
            "soFileInput"
        );


    if (!input) {

        return;

    }


    input.addEventListener(
        "change",
        function(event) {

            handleCreateSOFiles(
                event.target.files
            );

        }
    );

}


/* =========================================================
   SELECT CREATE SO FILES
========================================================= */

function selectCreateSOFiles() {

    const input =
        document.getElementById(
            "soFileInput"
        );


    if (input) {

        input.click();

    }

}


/* =========================================================
   HANDLE CREATE SO FILES
========================================================= */

function handleCreateSOFiles(files) {

    if (!files) {

        return;

    }


    Array.from(files)
        .forEach(
            function(file) {

                if (
                    file.type !==
                    "application/pdf"
                ) {

                    alert(
                        file.name +
                        " is not a PDF file."
                    );

                    return;

                }


                const exists =
                    soCreateFiles.some(
                        function(existing) {

                            return (

                                existing.name ===
                                file.name &&

                                existing.size ===
                                file.size

                            );

                        }
                    );


                if (!exists) {

                    soCreateFiles.push(
                        file
                    );

                }

            }
        );


    renderCreateSOFiles();

}


/* =========================================================
   RENDER CREATE SO FILES
========================================================= */

function renderCreateSOFiles() {

    const container =
        document.getElementById(
            "soFileList"
        );


    if (!container) {

        return;

    }


    container.innerHTML =
        "";


    if (
        soCreateFiles.length === 0
    ) {

        container.innerHTML = `

            <div class="no-files">
                No files selected.
            </div>

        `;

        return;

    }


    soCreateFiles.forEach(
        function(file, index) {

            const row =
                document.createElement(
                    "div"
                );


            row.className =
                "so-file-row";


            row.innerHTML = `

                <span>
                    ${escapeHTML(file.name)}
                </span>

                <button
                    type="button"
                    onclick="removeCreateSOFile(${index})"
                >
                    REMOVE
                </button>

            `;


            container.appendChild(
                row
            );

        }
    );

}


/* =========================================================
   REMOVE CREATE SO FILE
========================================================= */

function removeCreateSOFile(index) {

    if (
        index < 0 ||
        index >= soCreateFiles.length
    ) {

        return;

    }


    soCreateFiles.splice(
        index,
        1
    );


    renderCreateSOFiles();

}


/* =========================================================
   SET TEXT
========================================================= */

function setText(
    id,
    value
) {

    const element =
        document.getElementById(
            id
        );


    if (!element) {

        return;

    }


    element.textContent =
        value == null
            ? ""
            : value;

}


/* =========================================================
   GET VALUE
========================================================= */

function getValue(id) {

    const element =
        document.getElementById(
            id
        );


    if (!element) {

        return "";

    }


    if (
        element.tagName === "INPUT" ||
        element.tagName === "SELECT" ||
        element.tagName === "TEXTAREA"
    ) {

        return String(
            element.value ||
            ""
        ).trim();

    }


    return String(
        element.textContent ||
        ""
    ).trim();

}


/* =========================================================
   GET INPUT VALUE
========================================================= */

function getInputValue(id) {

    const element =
        document.getElementById(
            id
        );


    if (!element) {

        return 0;

    }


    return Number(
        element.value ||
        0
    );

}


/* =========================================================
   FOCUS ELEMENT
========================================================= */

function focusElement(id) {

    const element =
        document.getElementById(
            id
        );


    if (element) {

        element.focus();

    }

}


/* =========================================================
   MONEY FORMAT
========================================================= */

function formatMoney(value) {

    const number =
        Number(
            value || 0
        );


    return number.toLocaleString(
        "en-PH",
        {
            minimumFractionDigits:
                2,

            maximumFractionDigits:
                2
        }
    );

}


/* =========================================================
   HTML ESCAPE
========================================================= */

function escapeHTML(value) {

    return String(
        value == null
            ? ""
            : value
    )

    .replace(
        /&/g,
        "&amp;"
    )

    .replace(
        /</g,
        "&lt;"
    )

    .replace(
        />/g,
        "&gt;"
    )

    .replace(
        /"/g,
        "&quot;"
    )

    .replace(
        /'/g,
        "&#039;"
    );

}
