import path from 'node:path';
import picomatch from 'picomatch';
import type { Connection } from './deploy.ts';

export interface RemoteEntry {
  name: string;
  isDirectory: boolean;
}

export interface CleanupScope {
  /** Glob pattern of the deployed files, everything else is left alone */
  files: string;
  exclude?: string | string[];
  /** Relative paths of all local files and directories */
  local: Set<string>;
}

export interface StaleEntries {
  files: string[];
  /** Ordered so that children come before their parents */
  directories: string[];
}

/**
 * Finds remote files and directories below `remoteRoot` that do not exist
 * locally (anymore). Excluded entries and entries not matching the `files`
 * pattern are kept, as well as directories containing any of them.
 */
export async function findStaleEntries(
  connection: Pick<Connection, 'list'>,
  remoteRoot: string,
  scope: CleanupScope,
): Promise<StaleEntries> {
  const isIncluded = picomatch(scope.files, { dot: true });
  const isExcluded = scope.exclude
    ? picomatch(scope.exclude, { dot: true })
    : () => false;
  const stale: StaleEntries = { files: [], directories: [] };

  /** Collects stale entries and returns whether the directory ends up empty */
  const walk = async (relative: string): Promise<boolean> => {
    let empty = true;
    for (const entry of await connection.list(
      path.posix.join(remoteRoot, relative),
    )) {
      const child = path.posix.join(relative, entry.name);
      if (isExcluded(child)) {
        empty = false;
      } else if (entry.isDirectory) {
        const childEmpty = await walk(child);
        if (childEmpty && !scope.local.has(child) && isIncluded(child)) {
          stale.directories.push(child);
        } else {
          empty = false;
        }
      } else if (!scope.local.has(child) && isIncluded(child)) {
        stale.files.push(child);
      } else {
        empty = false;
      }
    }
    return empty;
  };

  await walk('');
  return stale;
}
