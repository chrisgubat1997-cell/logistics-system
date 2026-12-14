# LOGIS-TECH Autosweep Database

Create one dedicated Google Spreadsheet and set Apps Script Script Property AUTOSWEEP_DATABASE_ID to its ID. Both companies share this workbook but each record is scoped by COMPANY (GREENMETAL/GEMCOR or GREENLIGHT).

Original SOA PDFs are never uploaded to Drive or sent to Apps Script. The browser extracts values; only reviewed values and assignments are sent to the database.

## Sheets created by autosweepEnsureSheets_

1. AUTOSWEEP_VEHICLES — VEHICLE_ID, COMPANY, PLATE_NUMBER, TAG_NUMBER, STATUS, CREATED_AT, UPDATED_AT. Stores tag-to-plate mapping.
2. AUTOSWEEP_SOA — SOA_ID, COMPANY, ACCOUNT_NAME, ACCOUNT_NUMBER, TAG_NUMBER, PLATE_NUMBER, PERIOD_START, PERIOD_END, PREVIOUS_BALANCE, TOTAL_LOAD, TOTAL_USAGE, TOTAL_ADJUSTMENT, ENDING_BALANCE, TRANSACTION_COUNT, CREATED_BY, CREATED_AT. One row per vehicle SOA.
3. AUTOSWEEP_TRANSACTIONS — TRANSACTION_ID, SOA_ID, COMPANY, TAG_NUMBER, PLATE_NUMBER, TRANSACTION_DATE, TRANSACTION_TIME, REFERENCE_NUMBER, TRANSACTION_TYPE, DESCRIPTION, AMOUNT, ASSIGNMENT, ASSOCIATE_1_SHARE, ASSOCIATE_2_SHARE, CREATED_AT. One row per statement transaction.
4. AUTOSWEEP_ASSOCIATES — ASSOCIATE_ID, COMPANY, ASSOCIATE_NAME, STATUS. Optional associate master list; current assignment values are ASSOCIATE_1, ASSOCIATE_2, SHARED.

## Rules
- Parentheses in the source amount are interpreted as negative by the PDF parser; backend stores signed numbers.
- Toll usage is always stored as negative expense.
- Shared assignment splits signed amount 50/50; cent remainder is assigned to Associate 2.
- Actual vehicle balance is the statement ending balance, not the sum of associate balances.
- Duplicate company + tag + period is blocked.
- Associate balances and history are derived from saved SOA and transaction records.