/** Finds text that Link must never remember. When unsure, it refuses. */
const RULES: [RegExp, string][] = [
  [
    /\b(pass(word|code|phrase|wd)|pwd|pin( code| number)?|otp|one[- ]time code|security (code|answer|question)|recovery (code|key|phrase)|seed phrase|2fa|cvv|cvc)\b/i,
    'passwords or codes',
  ],
  [
    /\b(api|access|secret|private|ssh|licen[cs]e|encryption)[ _-]?(key|token)s?\b|\bbearer\b|\bsk-|\bgh[pousr]_|\bgithub_pat_|\bAKIA|\bxox[bap]-|-----BEGIN/i,
    'keys or tokens',
  ],
  [
    /\b(ssn|social security|passport|aadha+r|driv(er|ing)('?s)? licen[cs]e|national (id|insurance)|identity (card|number)|id number|tax (id|number)|visa number|voter id|pan (card|number))\b/i,
    'identity documents',
  ],
  [
    /\b(bank|iban|swift code|sort code|routing number|account (number|balance)|credit card|debit card|card number|salary|income|net worth|debts?|loans?|mortgage|overdraft|credit score|upi)\b/i,
    'financial details',
  ],
  [
    /\b(diagnos\w*|disease|illness|disorder|syndrome|cancer|diabet\w*|hiv|aids|asthma|epilep\w*|depress(ion|ed)|anxiety|bipolar|adhd|autis\w*|therap(y|ist)|psychiatr\w*|medication|medicine|prescri\w*|insulin|antidepress\w*|pregnan\w*|allerg\w*|blood (type|pressure|test)|surgery|symptoms?|medical|mg (daily|tablet)|dosage)\b/i,
    'health details',
  ],
  // Nine or more digits, however they are spaced, could be a card, account, phone or ID number.
  [/(?:\d[ -]?){9,}/, 'long numbers'],
  [/\b(?=\w*\d)(?=\w*[a-z])(?=\w*[A-Z])\w{20,}\b/, 'keys or tokens'],
];

export function findSensitive(text: string): string | null {
  const plain = text.normalize('NFKC').replace(/\p{Cf}/gu, '');
  return RULES.find(([pattern]) => pattern.test(plain))?.[1] ?? null;
}
