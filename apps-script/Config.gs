/* =========================================================
   LOGIS-TECH SYSTEM
   CONFIGURATION
   VERSION: 20261006-01
   ========================================================= */

const CONFIG = {

  SYSTEM_NAME: "LOGIS-TECH SYSTEM",

  // =======================================================
  // DATABASE
  // =======================================================

  DATABASE_SPREADSHEET_ID:
    "1hzv-55bHvUFVpwAFn9T6igSp6ePKvihaPfMomUj-GQQ",

  GREENMETAL_DATABASE_SPREADSHEET_ID:
    "1hzv-55bHvUFVpwAFn9T6igSp6ePKvihaPfMomUj-GQQ",

  GREENLIGHT_DATABASE_SPREADSHEET_ID:
    "1aEtv37K3hQuR_MRRoljpc5RUwlrVPr6Xco4SIUKQqjg",

  // DEMO environment: GEMCOR trial is configured; GPI is intentionally disabled.
  DEMO_USERS_SPREADSHEET_ID:
    "1VMGn30S5gUI90xCWj3_hyjydPmo1ZEmscH_5AcWRrJA",

  DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID:
    "10mkW_9Fafn-O4vnzpZDHa-hTVL--3QD0I3cbJdEsBHE",

  DEMO_GREENLIGHT_DATABASE_SPREADSHEET_ID: "",

  // Shared Autosweep database. LIVE is enabled; DEMO remains isolated until configured.
  AUTOSWEEP_SHARED_DATABASE_SPREADSHEET_ID:
    "1rrszJ0-C-sAcYlExWcpKzVgxUEun2GMZ-Fc8IYzkQ9M",

  DEMO_AUTOSWEEP_SHARED_DATABASE_SPREADSHEET_ID: "",


  // =======================================================
  // MAIN DRIVE FOLDER
  // =======================================================

  ROOT_FOLDER_ID:
    "11_PYxFBmzl2rgGIac89iBtTVG1Bq3Xw7",

  // Dedicated Drive folder for Request Center uploads.
  REQUEST_CENTER_ATTACHMENTS_FOLDER_ID:
    "1jN5awoeUjD_DS-0DlZl1NMk-VANBNusr",

  // Dedicated Drive folder for Help & Feedback uploads.
  HELP_FEEDBACK_ATTACHMENTS_FOLDER_ID:
    "1F2Fd-AOgKeW9YBI8w7u7gHB_RiiW5Xtq",

  DEMO_ROOT_FOLDER_ID:
    "1RBfN_IJfuF6RdU2W0cOoeps7R5HtJOFM",

  DEMO_REQUEST_CENTER_ATTACHMENTS_FOLDER_ID:
    "16wTqS8yYYj1T7-7t_4KmljNAsb5c0BwU",

  DEMO_HELP_FEEDBACK_ATTACHMENTS_FOLDER_ID:
    "1tcJV6ZJW1i19sNw_G38on8vm7-Kq3Dhd",


  // =======================================================
  // DATABASE SHEETS
  // =======================================================

  SHEETS: {

    USERS: "USERS",
    CUSTOMERS: "CUSTOMERS",
    VEHICLES: "VEHICLES",
    SETTINGS: "SETTINGS",

    SALES_ORDERS: "SALES_ORDERS",
    SALES_ORDER_ITEMS: "SALES_ORDER_ITEMS",

    DELIVERIES: "DELIVERIES",
    DELIVERY_RECEIPTS: "DELIVERY_RECEIPTS",
    DELIVERY_RECEIPT_ITEMS: "DELIVERY_RECEIPT_ITEMS",
    DR_MONITORING: "DR_MONITORING",

    TRIP_TICKETS: "TRIP_TICKETS",
    FUEL_TRANSACTIONS: "FUEL_TRANSACTIONS",
    MAINTENANCE: "MAINTENANCE",

    INVOICES: "INVOICES",
    INVOICE_ITEMS: "INVOICE_ITEMS",
    PAYMENTS: "PAYMENTS",
    TRANSACTION_DRAFTS: "TRANSACTION_DRAFTS",

    REQUESTS_MASTER: "REQUESTS_MASTER",
    REIMBURSEMENTS_MASTER: "REIMBURSEMENTS_MASTER",
    REQUEST_FOR_PAYMENT_MASTER: "REQUEST_FOR_PAYMENT_MASTER",
    LIQUIDATION_MASTER: "LIQUIDATION_MASTER",
    LIQUIDATION_DETAILS: "LIQUIDATION_DETAILS",
    REQUEST_ATTACHMENTS: "REQUEST_ATTACHMENTS",
    CUSTOMER_CREDITS: "CUSTOMER_CREDITS",
CUSTOMER_CREDIT_TRANSACTIONS: "CUSTOMER_CREDIT_TRANSACTIONS",

    REVOLVING_FUND_GROUPS: "REVOLVING_FUND_GROUPS",
    REVOLVING_FUND_TRANSACTIONS: "REVOLVING_FUND_TRANSACTIONS",
    REVOLVING_FUND_SETTINGS: "REVOLVING_FUND_SETTINGS",

    DOCUMENT_INDEX: "DOCUMENT_INDEX",

    ACTIVITY_LOG: "ACTIVITY_LOG",

    MESSAGES_THREADS: "MESSAGES_THREADS",
    MESSAGES: "MESSAGES",
    MESSAGES_READ_STATUS: "MESSAGES_READ_STATUS",
    MESSAGES_PARTICIPANTS: "MESSAGES_PARTICIPANTS"
  },


  // =======================================================
  // DRIVE FOLDERS
  // =======================================================

  FOLDERS: {

    DATABASE: "01_DATABASE",
    SALES_ORDER: "02_SALES_ORDER",
    DELIVERY_RECEIPT: "03_DELIVERY_RECEIPT",
    INVOICE: "04_INVOICE",
    PAYMENT: "05_PAYMENT",
    FLEET: "06_FLEET",
    REPORTS: "07_REPORTS",
    SYSTEM: "08_SYSTEM",
    REQUEST_CENTER_ATTACHMENTS: "09_REQUEST_CENTER_ATTACHMENTS",
    HELP_AND_FEEDBACK: "10_HELP_AND_FEEDBACK"

  },


  // =======================================================
  // NUMBERING
  // =======================================================

  PREFIX: {

    SO: "SO",
    DR: "DR",
    INV: "INV",
    PAY: "PAY",
    REQ: "REQ",
    LIQ: "LIQ",
    EXP: "EXP",
    ATT: "ATT",
    TRIP: "TRIP"
  },


  // =======================================================
  // SALES ORDER
  // =======================================================

  VAT_RATE: 0.12,

  TIMEZONE: Session.getScriptTimeZone() || "Asia/Manila"

};
