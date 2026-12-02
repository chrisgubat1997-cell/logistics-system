/* =========================================================
   LOGIS-TECH SYSTEM — SYSTEM MAINTENANCE CONTROL
   Stores the global maintenance switch in Apps Script
   Script Properties. No Google Sheet changes required.
========================================================= */

function isSystemMaintenanceEnabled_() {
  return PropertiesService.getScriptProperties()
    .getProperty("SYSTEM_MAINTENANCE_ENABLED") === "true";
}

function getSystemMaintenanceStatus_(payload) {
  // This endpoint is a public, read-only status check. Do not validate a
  // browser session here: a temporary CacheService miss must never force the
  // frontend to log the user out during its maintenance-status polling.
  // Admin-only controls remain protected by setSystemMaintenanceMode_().
  payload = payload || {};
  const props = PropertiesService.getScriptProperties();
  return {
    success: true,
    enabled: props.getProperty("SYSTEM_MAINTENANCE_ENABLED") === "true",
    message: props.getProperty("SYSTEM_MAINTENANCE_MESSAGE") ||
      "The system is temporarily unavailable while we perform maintenance.",
    updatedAt: props.getProperty("SYSTEM_MAINTENANCE_UPDATED_AT") || "",
    updatedBy: props.getProperty("SYSTEM_MAINTENANCE_UPDATED_BY") || "",
    isAdmin: false
  };
}

function setSystemMaintenanceMode_(payload) {
  const account = authorizeRole_(payload, ["ADMIN"]);
  const enabled = payload.enabled === true ||
    String(payload.enabled).toLowerCase() === "true";
  const message = String(payload.message ||
    "The system is temporarily unavailable while we perform maintenance.")
    .trim().slice(0, 300);
  PropertiesService.getScriptProperties().setProperties({
    SYSTEM_MAINTENANCE_ENABLED: enabled ? "true" : "false",
    SYSTEM_MAINTENANCE_MESSAGE: message,
    SYSTEM_MAINTENANCE_UPDATED_AT: new Date().toISOString(),
    SYSTEM_MAINTENANCE_UPDATED_BY: account.username
  }, false);
  return {
    success: true,
    enabled: enabled,
    message: enabled
      ? "Maintenance Mode enabled. Non-admin access is now blocked."
      : "System is back online for all users."
  };
}


/* =========================================================
   GLOBAL LIVE / DEMO ENVIRONMENT
   Environment is server-controlled through Script Properties.
========================================================= */
function getDatabaseEnvironmentStatus_() {
  const properties = PropertiesService.getScriptProperties();
  const environment = getDatabaseEnvironment_();
  return {
    success: true,
    environment: environment,
    updatedAt: properties.getProperty("GLOBAL_DATABASE_ENVIRONMENT_UPDATED_AT") || "",
    updatedBy: properties.getProperty("GLOBAL_DATABASE_ENVIRONMENT_UPDATED_BY") || "",
    greenmetalDemoConfigured: !!(CONFIG.DEMO_USERS_SPREADSHEET_ID && CONFIG.DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID &&
      CONFIG.DEMO_ROOT_FOLDER_ID && CONFIG.DEMO_REQUEST_CENTER_ATTACHMENTS_FOLDER_ID && CONFIG.DEMO_HELP_FEEDBACK_ATTACHMENTS_FOLDER_ID),
    greenlightDemoConfigured: !!(CONFIG.DEMO_GREENLIGHT_DATABASE_SPREADSHEET_ID),
    message: environment === "DEMO"
      ? "DEMO MODE is active. GEMCOR uses isolated demo databases and Drive storage."
      : "LIVE MODE is active. Production databases and Drive storage are in use."
  };
}

function setDatabaseEnvironment_(payload) {
  payload = payload || {};
  const admin = authorizeRole_(payload, ["ADMIN"]);
  if (!admin || admin.role !== "ADMIN") {
    return { success: false, code: "ADMIN_REQUIRED", message: "Only an authenticated ADMIN can change the global environment." };
  }

  const target = String(payload.environment || "").trim().toUpperCase();
  if (target !== "LIVE" && target !== "DEMO") {
    return { success: false, code: "INVALID_ENVIRONMENT", message: "Select LIVE or DEMO." };
  }

  if (target === "DEMO") {
    const required = [
      CONFIG.DEMO_USERS_SPREADSHEET_ID,
      CONFIG.DEMO_GREENMETAL_DATABASE_SPREADSHEET_ID,
      CONFIG.DEMO_ROOT_FOLDER_ID,
      CONFIG.DEMO_REQUEST_CENTER_ATTACHMENTS_FOLDER_ID,
      CONFIG.DEMO_HELP_FEEDBACK_ATTACHMENTS_FOLDER_ID
    ];
    if (required.some(function(id) { return !String(id || "").trim(); })) {
      return { success: false, code: "DEMO_NOT_READY", message: "DEMO databases or Drive folders are not fully configured." };
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const properties = PropertiesService.getScriptProperties();
    const current = getDatabaseEnvironment_();
    if (current === target) {
      return { success: true, environment: current, unchanged: true, message: "The system is already in " + current + " mode." };
    }
    properties.setProperty("GLOBAL_DATABASE_ENVIRONMENT", target);
    properties.setProperty("GLOBAL_DATABASE_ENVIRONMENT_UPDATED_AT", new Date().toISOString());
    properties.setProperty("GLOBAL_DATABASE_ENVIRONMENT_UPDATED_BY", String(admin.username || "ADMIN"));
    properties.setProperty("GLOBAL_ENV_VERSION", String(Number(getDatabaseEnvironmentVersion_()) + 1));
    return {
      success: true,
      environment: target,
      sessionInvalidated: true,
      message: "Global environment changed to " + target + ". All users must log in again."
    };
  } finally {
    lock.releaseLock();
  }
}
