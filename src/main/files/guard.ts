import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { basename, dirname, extname, join, normalize, parse, relative, sep } from 'node:path';

export interface Folder {
  id: string;
  /** Unique name that tools use, so that full paths stay out of requests. */
  name: string;
  path: string;
}

/** Files that hold secrets. Link does not list, read or move them. */
const SECRET =
  /^(\.|id_(rsa|dsa|ecdsa|ed25519)|credentials?\b|secrets?\b|passwords?\b|wallet\.dat)|\.(pem|key|pfx|p12|kdbx?|ppk|jks|keystore|ovpn|rdp|1pux|agilekeychain)$/i;
/** On macOS, /private/var/folders holds each user's own temporary files, not the system's. */
const SYSTEM =
  /^([a-z]:)?[\\/](?!private\/var\/folders\/)(windows|program files( \(x86\))?|programdata|system|library|usr|bin|sbin|etc|var|private|applications)([\\/]|$)/i;

export const isSecret = (name: string): boolean => SECRET.test(name);

/** Why a folder cannot be opened to Link, or null if it can. */
export function refuseFolder(path: string, forbidden: readonly string[]): string | null {
  const real = realpathSync(path);
  if (parse(real).root === real) return 'Choose a folder, not a whole drive.';
  if (SYSTEM.test(real)) return 'Link does not work in system folders.';
  if (isSecret(basename(real))) return 'This looks like a folder for secrets.';
  const inside = (parent: string, child: string) => (child + sep).startsWith(parent + sep);
  const own = forbidden.filter((item) => existsSync(item)).map((item) => realpathSync(item));
  if (own.some((item) => inside(item, real) || inside(real, item))) {
    return 'This folder holds Link’s own data. Choose a smaller one.';
  }
  return null;
}

/**
 * Turns "Downloads/report.pdf" into a real path. Throws unless every part is ordinary and the
 * result is inside the chosen folder, even after links are followed.
 */
export function resolveInside(folders: readonly Folder[], wanted: string): string {
  const [name = '', ...rest] = wanted.split(/[\\/]+/).filter(Boolean);
  const folder = folders.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!folder) throw new Error(`"${name}" is not one of your chosen folders.`);
  for (const part of rest) {
    // Also refuses drive letters, alternate streams, and names that Windows treats specially.
    const odd = /[<>:"|?*\p{Cc}]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/iu.test(part);
    if (part === '..' || part === '.' || odd) throw new Error(`"${part}" is not a usable name.`);
    if (isSecret(part)) throw new Error('Link does not touch files that may hold secrets.');
  }
  const root = realpathSync(folder.path);
  const path = normalize(join(root, ...rest));
  // The nearest part that exists must really be inside, whatever links lead to it.
  let existing = path;
  while (existing !== root) {
    const found = lstatSync(existing, { throwIfNoEntry: false });
    if (found?.isSymbolicLink()) throw new Error('Link does not follow shortcuts or links.');
    if (found) break;
    existing = dirname(existing);
  }
  const real = realpathSync(existing);
  if (real !== root && !real.startsWith(root + sep)) throw new Error('That is outside the folder.');
  return path;
}

/** The short form of a path, for people and for the model. */
export const shortPath = (folder: Folder, path: string): string =>
  [folder.name, ...relative(realpathSync(folder.path), path).split(sep)].filter(Boolean).join('/');

export const extension = (path: string): string => extname(path).toLowerCase();
