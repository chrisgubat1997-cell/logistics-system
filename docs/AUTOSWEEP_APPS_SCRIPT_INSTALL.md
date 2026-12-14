# Autosweep Apps Script Installation

1. Add apps-script/Autosweep.gs to the EXISTING LOGIS-TECH Apps Script project.
2. In Project Settings > Script Properties, add AUTOSWEEP_DATABASE_ID with the ID of the dedicated Autosweep spreadsheet.
3. Run autosweepEnsureSheets_ once in the Apps Script editor and authorize it.
4. In the existing authenticated doPost dispatcher, AFTER its normal session validation, add an action route. Adapt variable names to the existing project:

```javascript
if (String(action || '').indexOf('autosweep') === 0) {
  var result = handleAutosweepAction_(action, data || {}, user && (user.username || user.USERNAME));
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
```

5. Keep the existing authentication and company authorization checks. Do not expose a second unauthenticated public endpoint.
6. Deploy a new version of the existing Web App using its current execution and access settings.

NOTE: The Apps Script project source is not stored in this GitHub repository, so the dispatcher hook must be merged into the actual Workspace Apps Script project before frontend saving can be enabled.