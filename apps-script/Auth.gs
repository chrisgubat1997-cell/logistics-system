/* =========================================================
   LOGIS-TECH SYSTEM
   AUTHENTICATION
   Auth.gs
   VERSION: 20261007-01
========================================================= */


/* =========================================================
   CONFIGURATION
========================================================= */

const AUTH_SPREADSHEET_ID =
  "1pddE_22DUbvOv25gA87MTHXcxgai0c_l1XabHJg-QdQ";

const USERS_SHEET_NAME =
  "USERS";


/* =========================================================
   CREATE ACCOUNT
========================================================= */

function createAccount(payload) {

  payload =
    payload ||
    {};

  // Account creation is restricted server-side to an authenticated ADMIN session.
  const creator = authorizeRole_(payload, ["ADMIN"]);
  if (!creator || creator.role !== "ADMIN") {
    return {
      success: false,
      code: "ADMIN_REQUIRED",
      message: "Only an authenticated ADMIN account can create users."
    };
  }


  /* =======================================================
     GET VALUES
  ======================================================= */

  const fullName =
    String(
      payload.fullName ||
      ""
    ).trim();


  const username =
    String(
      payload.username ||
      ""
    ).trim();


  const email =
    String(
      payload.email ||
      ""
    ).trim();


  const password =
    String(
      payload.password ||
      ""
    );


  const accountType =
    String(
      payload.accountType ||
      ""
    ).trim()
    .toUpperCase();

  const companyAccess = String(payload.companyAccess || "").trim().toUpperCase();
  const requestedActiveCompany = String(payload.activeCompany || "").trim().toUpperCase();
  const defaultCompany = companyAccess === "GREENLIGHT"
    ? "GREENLIGHT"
    : companyAccess === "BOTH" && ["GREENMETAL", "GREENLIGHT"].includes(requestedActiveCompany)
      ? requestedActiveCompany
      : "GREENMETAL";

  if (getDatabaseEnvironment_() === "DEMO" &&
      (companyAccess === "GREENLIGHT" || (companyAccess === "BOTH" && defaultCompany === "GREENLIGHT"))) {
    return {
      success: false,
      code: "GPI_DEMO_NOT_CONFIGURED",
      message: "GPI DEMO is not configured yet. In DEMO mode, create GEMCOR-only accounts or set BOTH accounts to GEMCOR as their default company."
    };
  }


  /* =======================================================
     VALIDATION
  ======================================================= */

  if (!fullName) {

    return {

      success: false,

      message:
        "Full name is required."

    };

  }


  if (!username) {

    return {

      success: false,

      message:
        "Username is required."

    };

  }


  if (!email) {

    return {

      success: false,

      message:
        "Email is required."

    };

  }


  if (!password) {

    return {

      success: false,

      message:
        "Password is required."

    };

  }


  if (password.length < 6) {

    return {

      success: false,

      message:
        "Password must be at least 6 characters."

    };

  }


  const allowedRoles = [

    "SALES",
    "LOGISTICS",
    "ACCOUNTING",
    "FINANCE",
    "PAYMENT",
    "PRODUCTION",
    "PRODUCTION STAFF",
    "PRODUCTION TL",
    "TL WIRING",
    "TL BUSBARRING",
    "TL QC",
    "TL FINAL ASSEMBLY",
    "TL POWDER COATING",
    "TL FABRICATION",
    "TL MACHINES"

  ];

  if (!["GREENMETAL", "GREENLIGHT", "BOTH"].includes(companyAccess)) {
    return {
      success: false,
      code: "INVALID_COMPANY_ACCESS",
      message: "Select GEMCOR, GPI, or BOTH for company access."
    };
  }


  if (
    allowedRoles.indexOf(
      accountType
    ) === -1
  ) {

    return {

      success: false,

      message:
        "Invalid account type."

    };

  }


  /* =======================================================
     GET USERS SHEET
  ======================================================= */

  const spreadsheet =
    getSpreadsheetHandle_(getUsersSpreadsheetId_());


  const sheet =
    spreadsheet.getSheetByName(
      USERS_SHEET_NAME
    );


  if (!sheet) {

    throw new Error(
      'USERS sheet not found.'
    );

  }


  /* =======================================================
     CHECK HEADERS
  ======================================================= */

  const headers =
    sheet
      .getRange(
        1,
        1,
        1,
        12
      )
      .getValues()[0];


  const requiredHeaders = [

    "USER_ID",
    "USERNAME",
    "FULL_NAME",
    "EMAIL",
    "ROLE",
    "STATUS",
    "CREATED_AT",
    "UPDATED_AT",
    "LAST_LOGIN",
    "PASSWORD_HASH",
    "COMPANY_ACCESS",
    "DEFAULT_COMPANY"

  ];


  for (
    let i = 0;
    i < requiredHeaders.length;
    i++
  ) {

    if (
      String(
        headers[i] ||
        ""
      ).trim()
      !==
      requiredHeaders[i]
    ) {

      throw new Error(
        "USERS sheet headers are incorrect. " +
        "Expected column " +
        (i + 1) +
        ": " +
        requiredHeaders[i]
      );

    }

  }


  /* =======================================================
     READ EXISTING USERS
  ======================================================= */

  const lastRow =
    sheet.getLastRow();


  let records = [];


  if (lastRow >= 2) {

    records =
      sheet
        .getRange(
          2,
          1,
          lastRow - 1,
          12
        )
        .getValues();

  }


  /* =======================================================
     CHECK DUPLICATE USERNAME / EMAIL
  ======================================================= */

  const normalizedUsername =
    username.toLowerCase();


  const normalizedEmail =
    email.toLowerCase();


  for (
    let i = 0;
    i < records.length;
    i++
  ) {

    const existingUsername =
      String(
        records[i][1] ||
        ""
      )
      .trim()
      .toLowerCase();


    const existingEmail =
      String(
        records[i][3] ||
        ""
      )
      .trim()
      .toLowerCase();


    if (
      existingUsername ===
      normalizedUsername
    ) {

      return {

        success: false,

        message:
          "Username already exists."

      };

    }


    if (
      existingEmail ===
      normalizedEmail
    ) {

      return {

        success: false,

        message:
          "Email already exists."

      };

    }

  }


  /* =======================================================
     GENERATE USER ID
  ======================================================= */

  const userId =
    generateUserId();


  /* =======================================================
     HASH PASSWORD
  ======================================================= */

  const passwordHash =
    hashPassword(
      password
    );


  /* =======================================================
     TIMESTAMP
  ======================================================= */

  const now =
    new Date();


  /* =======================================================
     SAVE USER
  ======================================================= */

  sheet.appendRow([

    userId,

    username,

    fullName,

    email,

    accountType,

    "ACTIVE",

    now,

    now,

    "",

    passwordHash,

    companyAccess,

    defaultCompany

  ]);

  if (typeof productionAutoAssignTLRole_ === "function" && productionSectionForTLRole_(accountType)) {
    productionAutoAssignTLRole_(userId, username, fullName, accountType, creator.username);
  }


  /* =======================================================
     RESPONSE
  ======================================================= */

  return {

    success: true,

    message:
      "Account created successfully.",

    account: {

      userId:
        userId,

      username:
        username,

      fullName:
        fullName,

      email:
        email,

      role:
        accountType,

      status:
        "ACTIVE",

      companyAccess:
        companyAccess,

      defaultCompany:
        defaultCompany,

      activeCompany:
        defaultCompany,

      databaseEnvironment:
        getDatabaseEnvironment_(),

      allowedCompanies:
        companyAccess === "BOTH" ? ["GREENMETAL", "GREENLIGHT"] : [companyAccess]

    }

  };

}


/* =========================================================
   GENERATE USER ID
========================================================= */

function generateUserId() {

  const now =
    new Date();


  const year =
    Utilities.formatDate(
      now,
      Session.getScriptTimeZone(),
      "yyyy"
    );


  const randomPart =
    Utilities.getUuid()
      .replace(
        /-/g,
        ""
      )
      .substring(
        0,
        8
      )
      .toUpperCase();


  return (
    "USR-" +
    year +
    "-" +
    randomPart
  );

}


/* =========================================================
   HASH PASSWORD
========================================================= */

function hashPassword(password) {

  const digest =
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      password,
      Utilities.Charset.UTF_8
    );


  return digest
    .map(function (byte) {

      const value =
        byte < 0
          ? byte + 256
          : byte;

      return (
        value
          .toString(16)
          .padStart(2, "0")
      );

    })
    .join("");

}

/* =========================================================
   LOGIN USER
========================================================= */

function loginUser(payload) {

  payload =
    payload ||
    {};


  /* =======================================================
     GET VALUES
  ======================================================= */

  const username =
    String(
      payload.username ||
      ""
    ).trim();


  const password =
    String(
      payload.password ||
      "");


  /* =======================================================
     VALIDATION
  ======================================================= */

  if (!username) {

    return {

      success: false,

      message:
        "Username is required."

    };

  }


  if (!password) {

    return {

      success: false,

      message:
        "Password is required."

    };

  }


  /* =======================================================
     OPEN DATABASE
  ======================================================= */

  const spreadsheet =
    getSpreadsheetHandle_(getUsersSpreadsheetId_());


  const sheet =
    spreadsheet.getSheetByName(
      USERS_SHEET_NAME
    );


  if (!sheet) {

    throw new Error(
      "USERS sheet not found."
    );

  }


  /* =======================================================
     GET USERS
  ======================================================= */

  const lastRow =
    sheet.getLastRow();


  if (lastRow < 2) {

    return {

      success: false,

      message:
        "No user accounts found."

    };

  }


  const records =
    sheet
      .getRange(
        2,
        1,
        lastRow - 1,
        12
      )
      .getValues();


  /* =======================================================
     FIND USER
  ======================================================= */

  const normalizedUsername =
    username.toLowerCase();


  let userRecord = null;


  for (
    let i = 0;
    i < records.length;
    i++
  ) {

    const existingUsername =
      String(
        records[i][1] ||
        ""
      )
      .trim()
      .toLowerCase();


    if (
      existingUsername ===
      normalizedUsername
    ) {

      userRecord =
        records[i];

      break;

    }

  }


  /* =======================================================
     USER NOT FOUND
  ======================================================= */

  if (!userRecord) {

    return {

      success: false,

      message:
        "Invalid username or password."

    };

  }


  /* =======================================================
     READ USER DATA
  ======================================================= */

  const userId =
    String(
      userRecord[0] ||
      ""
    );


  const savedUsername =
    String(
      userRecord[1] ||
      ""
    );


  const fullName =
    String(
      userRecord[2] ||
      ""
    );


  const email =
    String(
      userRecord[3] ||
      ""
    );


  const role =
    String(
      userRecord[4] ||
      ""
    );

  // Enforce maintenance mode on the server before issuing any session.
  // ADMIN remains able to sign in and restore the system.
  if (isSystemMaintenanceEnabled_() && role.trim().toUpperCase() !== "ADMIN") {
    return {
      success: false,
      code: "MAINTENANCE_MODE",
      message: "System Under Maintenance. Please check back later."
    };
  }


  const status =
    String(
      userRecord[5] ||
      ""
    )
    .trim()
    .toUpperCase();


  const savedPasswordHash =
    String(
      userRecord[9] ||
      ""
    );

  const companyAccess = String(userRecord[10] || "").trim().toUpperCase();
  const defaultCompany = String(userRecord[11] || "").trim().toUpperCase();

  const allowedCompanies = companyAccess === "BOTH"
    ? ["GREENMETAL", "GREENLIGHT"]
    : companyAccess.split(/[,;|]/).map(function(value) { return value.trim(); }).filter(Boolean);

  if (!["GREENMETAL", "GREENLIGHT", "BOTH"].includes(companyAccess) ||
      !["GREENMETAL", "GREENLIGHT"].includes(defaultCompany) ||
      allowedCompanies.indexOf(defaultCompany) < 0) {
    return {
      success: false,
      message: "Your account has no valid company assignment. Please contact the administrator to set COMPANY_ACCESS and DEFAULT_COMPANY in the central USERS database."
    };
  }

  if (getDatabaseEnvironment_() === "DEMO" && defaultCompany === "GREENLIGHT") {
    return {
      success: false,
      code: "GPI_DEMO_NOT_CONFIGURED",
      message: "Greenlight DEMO is not configured yet. Please ask the administrator to assign GEMCOR as your default company for DEMO testing."
    };
  }

  const environmentAllowedCompanies = getDatabaseEnvironment_() === "DEMO"
    ? allowedCompanies.filter(function(company) { return company === "GREENMETAL"; })
    : allowedCompanies;

  /* =======================================================
     CHECK ACCOUNT STATUS
  ======================================================= */

  if (
    status !==
    "ACTIVE"
  ) {

    return {

      success: false,

      message:
        "Your account is not active. Please contact the administrator."

    };

  }


  /* =======================================================
     HASH ENTERED PASSWORD
  ======================================================= */

  const enteredPasswordHash =
    hashPassword(
      password
    );


  /* =======================================================
     CHECK PASSWORD
  ======================================================= */

  if (
    enteredPasswordHash !==
    savedPasswordHash
  ) {

    return {

      success: false,

      message:
        "Invalid username or password."

    };

  }


  /* =======================================================
     UPDATE LAST LOGIN
  ======================================================= */

  const now =
    new Date();


  /*
     Column I = LAST_LOGIN
     User row = records index + 2
  */

  const userRow =
    records.indexOf(
      userRecord
    ) + 2;


  sheet
    .getRange(
      userRow,
      9
    )
    .setValue(
      now
    );


    /* =======================================================
     ISSUE SERVER-SIDE SESSION
  ======================================================= */

  const sessionToken = Utilities.getUuid() + "." + Utilities.getUuid();
  CacheService.getScriptCache().put(
    "LOGISTECH_SESSION_" + sessionToken,
    JSON.stringify({
      userId: userId,
      username: savedUsername,
      companyAccess: companyAccess,
      defaultCompany: defaultCompany,
      activeCompany: defaultCompany,
      environmentVersion: getDatabaseEnvironmentVersion_()
    }),
    21600
  );

  /* =======================================================
     LOGIN SUCCESS
  ======================================================= */

  return {

    success: true,

    message:
      "Login successful.",

    account: {

      userId:
        userId,

      username:
        savedUsername,

      fullName:
        fullName,

      email:
        email,

      role:
        role,

      status:
        status,

      companyAccess:
        companyAccess,

      defaultCompany:
        defaultCompany,

      activeCompany:
        defaultCompany,

      databaseEnvironment:
        getDatabaseEnvironment_(),

      allowedCompanies:
        environmentAllowedCompanies,

      sessionToken:
        sessionToken

    }

  };

}