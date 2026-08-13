function solveCaptcha(instruction, value) {
  const instr = instruction.toLowerCase().trim();
  const captcha = value.trim();

  // Arithmetic CAPTCHA
  if (/[+\-*/]/.test(captcha)) {
    const expression = captcha
      .replace(/=\s*\?$/, '')
      .trim();

    return String(
      Function(`"use strict"; return (${expression})`)()
    );
  }

  const numbers = captcha.match(/\d/g);

  if (!numbers || numbers.length === 0) {
    throw new Error(
      `No numbers found in captcha: "${value}"`
    );
  }

  const ordinalMap = {
    first: 0,
    '1st': 0,

    second: 1,
    '2nd': 1,

    third: 2,
    '3rd': 2,

    fourth: 3,
    '4th': 3,

    fifth: 4,
    '5th': 4,

    last: -1
  };

  for (const [word, index] of Object.entries(ordinalMap)) {
    if (instr.includes(word)) {
      if (index === -1) {
        return numbers[numbers.length - 1];
      }

      if (numbers[index] !== undefined) {
        return numbers[index];
      }
    }
  }

  throw new Error(
    `Unrecognized captcha: "${instruction}" / "${value}"`
  );
}

module.exports = { solveCaptcha };