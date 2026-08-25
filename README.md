# Trademark Application Tracker

Automates looking up Trademark Application status on the IP India portal.

## Setup

npm install
npx playwright install chromium

Add application numbers to `appNumbers.txt`, one per line.

## Usage

node run.js

1. A browser window opens.
2. Log in manually (email, captcha, OTP).
3. Click "Trade Mark Application/Registered Mark" → click "National".
4. Confirm you're on the search page, then press Enter in the terminal.
5. The script takes over: enters app no. + captcha, submits, saves status
   and table data, clicks back, repeats for every number in the list.

## Output

`results.csv` — columns: AppNo, Status, UserDetail, ValidUpto.
Written incrementally, so a crash mid-run doesn't lose progress.

## Files

- `run.js` — main automation loop
- `captchaSolver.js` — solves the text-logic captcha (arithmetic / "Nth number")
- `appNumbers.txt` — input list
- `results.csv` — output (generated)

## Notes

- Session stays alive only within one browser run — if it expires mid-list, rerun `node run.js`.
- Selectors are tied to current site markup; if IP India changes page structure, selectors in `run.js` need updating.
- There is rate limiting on the Website so use at your own risk, your ip may get blocked.
