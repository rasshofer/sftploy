import { findStaleEntries, type RemoteEntry } from './clean.ts';
import { collectFiles, remotePath, type LocalFile } from './files.ts';
import { withRetry, type RetryOptions } from './retry.ts';

export interface DeployOptions {
  host: string;
  port?: number;
  username?: string;
  password?: string;
  /** Glob pattern or explicit list of files (relative to `localRoot`) */
  files?: string | string[];
  localRoot?: string;
  remoteRoot?: string;
  /** Glob patterns to ignore (only applied when `files` is a pattern) */
  exclude?: string | string[];
  /** Number of connections used to upload files in parallel */
  concurrency?: number;
  /**
   * Number of retries when the server drops the connection while connecting,
   * e.g. because too many connections are opened at once (default: 3)
   */
  retries?: number;
  /**
   * Delay before the first retry in milliseconds, doubled for each further
   * one (default: 1000)
   */
  retryDelay?: number;
  /**
   * Removes remote files and directories that do not exist locally, except
   * for excluded ones (requires `files` to be a glob pattern)
   */
  delete?: boolean;
  /** Only determines what would be uploaded and deleted */
  dryRun?: boolean;
  /** Called after each uploaded or deleted file and directory */
  onProgress?: (event: ProgressEvent) => void;
}

export interface ProgressEvent {
  type: 'upload' | 'delete';
  /** Path relative to `remoteRoot` (directories end with a slash) */
  path: string;
}

export interface DeployResult {
  directories: string[];
  files: string[];
  /** Removed remote files and directories (directories end with a slash) */
  deleted: string[];
  /** Whether nothing was actually changed */
  dryRun: boolean;
}

/** A connection to the remote server, implemented per protocol */
export interface Connection {
  /** Resolves a remote path to the form used for all further operations */
  resolve(remotePath: string): string;
  /** Creates a directory including its parents unless it exists */
  ensureDir(remotePath: string): Promise<void>;
  upload(localPath: string, remotePath: string): Promise<void>;
  /** Lists the contents of a directory */
  list(remotePath: string): Promise<RemoteEntry[]>;
  removeFile(remotePath: string): Promise<void>;
  /** Removes an empty directory */
  removeDir(remotePath: string): Promise<void>;
  close(): Promise<void>;
}

/**
 * Opens the connections one after another, as servers tend to drop
 * connections when too many are being opened at once. Only the first one is
 * required, the deployment continues with fewer connections if any further
 * one fails.
 */
async function openConnections(
  count: number,
  connect: () => Promise<Connection>,
  retry: RetryOptions,
): Promise<Connection[]> {
  const connections = [await withRetry(connect, retry)];
  while (connections.length < count) {
    try {
      connections.push(await connect());
    } catch {
      break;
    }
  }
  return connections;
}

/** Each connection uploads the next pending file until none are left */
async function uploadFiles(
  connections: Connection[],
  files: LocalFile[],
  remoteRoot: string,
  onProgress?: (event: ProgressEvent) => void,
): Promise<void> {
  let next = 0;
  let failed = false;
  const results = await Promise.allSettled(
    connections.map(async (connection) => {
      while (!failed && next < files.length) {
        const file = files[next++]!;
        try {
          await connection.upload(
            file.local,
            remotePath(remoteRoot, file.relative),
          );
          onProgress?.({ type: 'upload', path: file.relative });
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }),
  );
  const rejected = results.find((result) => result.status === 'rejected');
  if (rejected) {
    throw rejected.reason;
  }
}

export async function deploy<T extends DeployOptions>(
  opts: T,
  connect: (options: T) => Promise<Connection>,
): Promise<DeployResult> {
  const options = {
    files: '**/*',
    localRoot: process.cwd(),
    remoteRoot: '/',
    ...opts,
  };

  if (
    options.port !== undefined &&
    !(
      Number.isInteger(options.port) &&
      options.port > 0 &&
      options.port < 65536
    )
  ) {
    throw new Error(`Invalid port: ${options.port}`);
  }

  if (
    options.concurrency !== undefined &&
    !(Number.isInteger(options.concurrency) && options.concurrency > 0)
  ) {
    throw new Error(`Invalid concurrency: ${options.concurrency}`);
  }

  if (
    options.retries !== undefined &&
    !(Number.isInteger(options.retries) && options.retries >= 0)
  ) {
    throw new Error(`Invalid retries: ${options.retries}`);
  }

  if (
    options.retryDelay !== undefined &&
    !(Number.isFinite(options.retryDelay) && options.retryDelay >= 0)
  ) {
    throw new Error(`Invalid retry delay: ${options.retryDelay}`);
  }

  if (options.delete && Array.isArray(options.files)) {
    throw new Error(
      'The delete option cannot be combined with a list of files, as everything else would be deleted.',
    );
  }

  const { directories, files } = await collectFiles(options);
  const local = {
    directories,
    files: files.map((file) => file.relative),
  };
  // A dry run only needs one connection to look for stale files
  const connections = await openConnections(
    options.dryRun
      ? 1
      : Math.max(1, Math.min(options.concurrency ?? 1, files.length)),
    () => connect(options),
    { retries: options.retries ?? 3, delay: options.retryDelay ?? 1000 },
  );

  let deleted: string[] = [];

  try {
    const [first] = connections;
    const remoteRoot = first!.resolve(options.remoteRoot);

    if (!options.dryRun) {
      for (const directory of ['', ...directories]) {
        await first!.ensureDir(remotePath(remoteRoot, directory));
      }
      await uploadFiles(connections, files, remoteRoot, options.onProgress);
    }

    // Stale entries are only removed once everything has been uploaded
    if (options.delete) {
      const stale = await findStaleEntries(first!, remoteRoot, {
        files: options.files as string,
        exclude: options.exclude,
        local: new Set([...local.directories, ...local.files]),
      });
      deleted = [
        ...stale.files,
        ...stale.directories.map((directory) => `${directory}/`),
      ];
      if (!options.dryRun) {
        for (const file of stale.files) {
          await first!.removeFile(remotePath(remoteRoot, file));
          options.onProgress?.({ type: 'delete', path: file });
        }
        for (const directory of stale.directories) {
          await first!.removeDir(remotePath(remoteRoot, directory));
          options.onProgress?.({ type: 'delete', path: `${directory}/` });
        }
      }
    }
  } catch (error) {
    // Closing a broken connection may fail as well, but the original error is
    // the one that matters
    await Promise.allSettled(
      connections.map((connection) => connection.close()),
    );
    throw error;
  }
  await Promise.all(connections.map((connection) => connection.close()));

  return { ...local, deleted, dryRun: !!options.dryRun };
}
