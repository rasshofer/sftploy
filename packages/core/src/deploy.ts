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
}

export interface DeployResult {
  directories: string[];
  files: string[];
}

/** A connection to the remote server, implemented per protocol */
export interface Connection {
  /** Resolves a remote path to the form used for all further operations */
  resolve(remotePath: string): string;
  /** Creates a directory including its parents unless it exists */
  ensureDir(remotePath: string): Promise<void>;
  upload(localPath: string, remotePath: string): Promise<void>;
  close(): Promise<void>;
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

  const { directories, files } = await collectFiles(options);
  const connection = await connect(options);

  try {
    const remoteRoot = connection.resolve(options.remoteRoot);
    for (const directory of ['', ...directories]) {
      await connection.ensureDir(remotePath(remoteRoot, directory));
    }
    for (const file of files) {
      await connection.upload(
        file.local,
        remotePath(remoteRoot, file.relative),
      );
    }
  } catch (error) {
    // Closing a broken connection may fail as well, but the original error is
    // the one that matters
    await connection.close().catch(() => {});
    throw error;
  }
  await connection.close();

  return { directories, files: files.map((file) => file.relative) };
}
