const { chromium } = require('playwright');
const fs = require('fs');
const readline = require('readline');
const { solveCaptcha } = require('./captchaSolver');

const START_URL = 'https://tmrsearch.ipindia.gov.in/estatus/';

const appNumbers = fs.readFileSync('appNumbers.txt', 'utf-8')
  .split('\n')
  .map(s => s.trim())
  .filter(Boolean);

function waitForEnter(promptText) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question(promptText, () => {
      rl.close();
      resolve();
    });
  });
}

// --------------------------------------------------
// Read already-processed application numbers
// --------------------------------------------------

const outFile = 'results.csv';

const processedAppNumbers = new Set();

if (fs.existsSync(outFile)) {
  const existingResults = fs.readFileSync(
    outFile,
    'utf-8'
  );

  const lines = existingResults
    .split('\n')
    .slice(1); // skip header

  for (const line of lines) {
    if (!line.trim()) continue;

    const appNo = line
      .split(',')[0]
      .trim();

    if (appNo) {
      processedAppNumbers.add(appNo);
    }
  }
}

console.log(
  `Already processed: ${processedAppNumbers.size}`
);

// --------------------------------------------------
// CAPTCHA handling
// --------------------------------------------------

async function waitForCaptcha(
  page,
  previousCaptcha = null
) {
  await page.waitForFunction(
    (previousCaptcha) => {
      const captcha = document.querySelector(
        '#CaptchModel_CaptchaNumbers'
      );

      const instruction = document.querySelector(
        '#captchatext'
      );

      if (!captcha || !instruction) {
        return false;
      }

      const value = captcha.value.trim();
      const text = instruction.textContent.trim();

      if (!value || !text) {
        return false;
      }

      // Make sure this isn't the previous CAPTCHA
      if (
        previousCaptcha !== null &&
        value === previousCaptcha
      ) {
        return false;
      }

      return true;
    },
    previousCaptcha,
    {
      timeout: 60000
    }
  );

  return {
    value: await page.inputValue(
      '#CaptchModel_CaptchaNumbers'
    ),

    instruction: (
      await page.textContent('#captchatext')
    ).trim()
  };
}

// --------------------------------------------------
// Search one application
// --------------------------------------------------

async function searchOne(
  page,
  appNo,
  captcha
) {
  const answer = solveCaptcha(
    captcha.instruction,
    captcha.value
  );

  console.log(
    `${appNo}: CAPTCHA "${captcha.value}" -> "${answer}"`
  );

  // Fill application number
  await page.fill(
    '#ApplicationNumber',
    appNo
  );

  // Fill CAPTCHA answer
  await page.fill(
    '#CaptchModel_CaptchaAnswer',
    answer
  );

  // Make sure form is ready
  await page.waitForFunction(() => {
    const app = document.querySelector(
      '#ApplicationNumber'
    );

    const captchaAnswer = document.querySelector(
      '#CaptchModel_CaptchaAnswer'
    );

    const button = document.querySelector(
      '#btnView'
    );

    return (
      app &&
      app.value.trim() !== '' &&
      captchaAnswer &&
      captchaAnswer.value.trim() !== '' &&
      button &&
      !button.disabled
    );
  }, null, {
    timeout: 60000
  });

  console.log({
    appNumber: await page.inputValue(
      '#ApplicationNumber'
    ),

    captchaAnswer: await page.inputValue(
      '#CaptchModel_CaptchaAnswer'
    ),

    buttonVisible: await page.locator(
      '#btnView'
    ).isVisible(),

    buttonEnabled: await page.locator(
      '#btnView'
    ).isEnabled(),

    url: page.url()
  });

  const viewButton = page.locator(
    '#btnView'
  );

  await viewButton.waitFor({
    state: 'visible',
    timeout: 60000
  });

  console.log('Clicking View...');

  await viewButton.click();

  console.log('View clicked.');

  // Wait for result page
  await page.waitForFunction(() => {
    const spans = Array.from(
      document.querySelectorAll('td span')
    );

    return spans.some(span =>
      span.textContent.trim().startsWith('Status')
    );
  }, null, {
    timeout: 60000
  });

  // --------------------------------------------------
  // Extract status
  // --------------------------------------------------

  const status = await page.evaluate(() => {
    const spans = Array.from(
      document.querySelectorAll('td span')
    );

    const statusLabel = spans.find(span =>
      span.textContent.trim().startsWith('Status')
    );

    if (!statusLabel) {
      return null;
    }

    const valueSpan =
      statusLabel.nextElementSibling;

    return valueSpan
      ? valueSpan.textContent.trim()
      : null;
  });

  // --------------------------------------------------
  // Extract User Detail / Valid Upto
  // --------------------------------------------------

  const tableData = await page.evaluate(() => {
    const tables = Array.from(
      document.querySelectorAll('table')
    );

    for (const table of tables) {
      const headerCells = Array.from(
        table.querySelectorAll('tr')[0]
          ?.querySelectorAll('th, td') || []
      );

      const headers = headerCells.map(
        cell => cell.textContent.trim()
      );

      const userIdx = headers.findIndex(
        header =>
          header.includes('User Detail')
      );

      const validIdx = headers.findIndex(
        header =>
          header.includes('Valid Upto') ||
          header.includes('Renewed Upto')
      );

      if (
        userIdx !== -1 &&
        validIdx !== -1
      ) {
        const rows = Array.from(
          table.querySelectorAll('tr')
        ).slice(1);

        return rows.map(row => {
          const cells = Array.from(
            row.querySelectorAll('td')
          );

          return {
            userDetail:
              cells[userIdx]?.textContent.trim() || '',

            validUpto:
              cells[validIdx]?.textContent.trim() || ''
          };
        });
      }
    }

    return [];
  });

  return {
    appNo,
    status,
    tableData,
    captchaValue: captcha.value
  };
}

// --------------------------------------------------
// Main
// --------------------------------------------------

(async () => {
  const browser = await chromium.launch({
    headless: false
  });

  const context = await browser.newContext();

  const page = await context.newPage();

  await page.goto(START_URL);

  await waitForEnter(
    'Log in manually, click "Trade Mark Application", click "National", ' +
    'confirm you\'re on the search page, then press Enter here...\n'
  );

  // Create output file only if it doesn't exist.
  if (!fs.existsSync(outFile)) {
    fs.writeFileSync(
      outFile,
      'AppNo,Status,UserDetail,ValidUpto\n'
    );
  }

  let previousCaptcha = null;

  for (const appNo of appNumbers) {

    // ------------------------------------------------
    // Skip already processed applications
    // ------------------------------------------------

    if (processedAppNumbers.has(appNo)) {
      console.log(
        `SKIPPING ${appNo} — already present in ${outFile}`
      );

      continue;
    }

    try {

      // Return to search page after the first application
      if (previousCaptcha !== null) {
        console.log(
          'Returning to search page...'
        );

        await page.goBack();

        console.log(
          'Waiting for new CAPTCHA...'
        );
      }

      // Wait for CAPTCHA
      const captcha = await waitForCaptcha(
        page,
        previousCaptcha
      );

      console.log(
        `CAPTCHA loaded: "${captcha.value}" — "${captcha.instruction}"`
      );

      // Search
      const result = await searchOne(
        page,
        appNo,
        captcha
      );

      previousCaptcha =
        result.captchaValue;

      // ------------------------------------------------
      // Save results
      // ------------------------------------------------

      if (result.tableData.length === 0) {

        fs.appendFileSync(
          outFile,
          `${result.appNo},${result.status},,\n`
        );

      } else {

        for (const row of result.tableData) {

          fs.appendFileSync(
            outFile,
            `${result.appNo},${result.status},"${row.userDetail}","${row.validUpto}"\n`
          );

        }
      }

      // Add it to the Set immediately so it is
      // considered processed during this run too.
      processedAppNumbers.add(appNo);

      console.log(
        `OK: ${appNo} -> ${result.status}`
      );

    } catch (err) {

      fs.appendFileSync(
        outFile,
        `${appNo},ERROR: ${err.message},,\n`
      );

      // Errors are also considered processed.
      processedAppNumbers.add(appNo);

      console.error(
        `FAILED: ${appNo} -> ${err.message}`
      );
    }
  }

  console.log(
    `Done. Results in ${outFile}`
  );

  await browser.close();
})();