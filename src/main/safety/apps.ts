import type { WindowInfo } from '../../shared/ui-tree';

/** Always blocked: Link neither looks at these nor acts in them. Settings can only add more. */
const PASSWORD_MANAGERS = [
  'password manager',
  'credential manager',
  'authenticator',
  'authy',
  '1password',
  'bitwarden',
  'dashlane',
  'enpass',
  'keepass',
  'keepassxc',
  'keeper password',
  'keeperpasswordmanager',
  'keychain access',
  'lastpass',
  'nordpass',
  'proton pass',
  'protonpass',
  'roboform',
];
const BANKING =
  /\b(bank|banking|netbanking|paypal|venmo|cash app|zelle|transferwise|wise account|revolut|monzo|coinbase|binance|kraken|metamask|chase|wells fargo|citibank|barclays|hsbc|icici|hdfc|sbi|axis bank)\b/i;

const TERMINALS = new Set([
  'windowsterminal',
  'terminal',
  'cmd',
  'command prompt',
  'powershell',
  'powershell_ise',
  'windows powershell',
  'windows powershell ise',
  'pwsh',
  'conhost',
  'openconsole',
  'wezterm',
  'wezterm-gui',
  'alacritty',
  'mintty',
  'git bash',
  'putty',
  'kitty',
  'hyper',
  'tabby',
  'warp',
  'iterm',
  'iterm2',
  'ghostty',
  'wsl',
  'ubuntu',
]);

const clean = (text: string) => text.normalize('NFKC').toLowerCase().trim();

export function isBlockedName(name: string, extra: readonly string[]): boolean {
  const text = clean(name);
  return (
    /^passwords\b/.test(text) ||
    PASSWORD_MANAGERS.some((entry) => text.includes(entry)) ||
    extra.some((entry) => text.includes(clean(entry))) ||
    BANKING.test(text)
  );
}

/** Browsers show the site in the title, so the title is checked as well as the app. */
export function isBlockedWindow(window: WindowInfo, extra: readonly string[]): boolean {
  return isBlockedName(window.appName, extra) || isBlockedName(window.title, extra);
}

export function isTerminalName(name: string): boolean {
  const text = clean(name).replace(/\.exe$/, '');
  return TERMINALS.has(text) || /\b(terminal|command prompt|powershell)\b/.test(text);
}

export function isTerminalWindow(window: WindowInfo): boolean {
  // The Run box starts programs, so it counts as a terminal.
  const runBox = clean(window.appName) === 'explorer' && clean(window.title) === 'run';
  return runBox || isTerminalName(window.appName);
}
