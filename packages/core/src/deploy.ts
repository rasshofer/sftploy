import { findStaleEntries, type RemoteEntry } from './clean.ts';
import { collectFiles, remotePath } from './files.ts';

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
   * Removes remote files and directories that do not exist locally, except
   * for excluded ones (requires `files` to be a glob pattern)
   */
  delete?: boolean;
}

export interface DeployResult {
  directories: string[];
  files: string[];
  /** Removed remote files and directories (directories end with a slash) */
  deleted: string[];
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

async function openConnections(
  count: number,
  connect: () => Promise<Connection>,
): Promise<Connection[]> {
  const results = await Promise.allSettled(
    Array.from({ length: count }, connect),
  );
  const rejected = results.find((result) => result.status === 'rejected');
  if (rejected) {
    await Promise.allSettled(
      results.map((result) =>
        result.status === 'fulfilled' ? result.value.close() : undefined,
      ),
    );
    throw rejected.reason;
  }
  return results.map(
    (result) => (result as PromiseFulfilledResult<Connection>).value,
  );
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

  if (options.delete && Array.isArray(options.files)) {
    throw new Error(
      'The delete option cannot be combined with a list of files, as everything else would be deleted.',
    );
  }

  const { directories, files } = await collectFiles(options);
  const connections = await openConnections(
    Math.max(1, Math.min(options.concurrency ?? 1, files.length)),
    () => connect(options),
  );

  const deleted: string[] = [];

  try {
    const [first] = connections;
    const remoteRoot = first!.resolve(options.remoteRoot);
    for (const directory of ['', ...directories]) {
      await first!.ensureDir(remotePath(remoteRoot, directory));
    }

    // Each connection uploads the next pending file until none are left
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

    // Stale entries are only removed once everything has been uploaded
    if (options.delete) {
      const stale = await findStaleEntries(first!, remoteRoot, {
        files: options.files as string,
        exclude: options.exclude,
        local: new Set([...directories, ...files.map((file) => file.relative)]),
      });
      for (const file of stale.files) {
        await first!.removeFile(remotePath(remoteRoot, file));
        deleted.push(file);
      }
      for (const directory of stale.directories) {
        await first!.removeDir(remotePath(remoteRoot, directory));
        deleted.push(`${directory}/`);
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

  return { directories, files: files.map((file) => file.relative), deleted };
}
