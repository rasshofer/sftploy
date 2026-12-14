# SFTPloy

> A simple (CLI) tool to deploy stuff via SFTP

[![CI](https://github.com/rasshofer/sftploy/actions/workflows/ci.yml/badge.svg)](https://github.com/rasshofer/sftploy/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/sftploy.svg)](https://www.npmjs.com/package/sftploy)

(Check out [ftploy](https://www.npmjs.com/package/ftploy) for FTP deployments. Both are developed in [one repository](https://github.com/rasshofer/sftploy).)

## Requirements

Node.js 22 (22.22.2 or newer), 24 (24.15.0 or newer) or 26+.

## Usage

```shell
npm install --save-dev sftploy
```

```js
import { sftploy } from 'sftploy';

try {
  const { files, deleted } = await sftploy({
    username: 'john',
    password: 'abc123',
    host: 'example.com',
    port: 22,
    localRoot: './build',
    remoteRoot: '/www/example.com/',
    exclude: ['.git/**', 'uploads/**'],
    delete: true,
    onProgress: ({ type, path }) => console.log(type, path),
  });
  console.log(`Deployed ${files.length} files, deleted ${deleted.length}.`);
} catch (error) {
  console.error('Deployment failed.', error);
}
```

`sftploy()` resolves with the uploaded `files`, the created `directories` and the `deleted` entries (all relative to `remoteRoot`). The package ships TypeScript types (`SftployOptions`, `SftployResult`, `ProgressEvent`).

## CLI

```shell
npm install -g sftploy
```

```shell
$ sftploy
```

`sftploy --help` lists all options, `sftploy --version` shows the installed version.

The following options may be stored within a `sftploy.json` file in the root of your project or passed as parameters or environment variables (prefixed using `SFTPLOY_`). Parameters take precedence over environment variables, which take precedence over `sftploy.json`. For example, your username and password may be provided in the following three ways.

### `sftploy.json` file

```json
{
  "username": "john",
  "password": "abc123"
}
```

### Parameters

```shell
$ sftploy --username="john" --password="abc123"
```

Parameters may be written in camel case or kebab case (e.g. `--localRoot` or `--local-root`).

### Environment variables

```shell
$ SFTPLOY_USERNAME="john" SFTPLOY_PASSWORD="abc123" sftploy
```

## Options

### `username`

The SFTP username.

### `password`

The SFTP password. In case no password is provided, the CLI will prompt you for it.

### `privateKey`

The path to an SSH private key file.

### `host`

The SFTP host.

### `port`

The SFTP port.

Default: `22`

### `files`

An array of files or a glob pattern to select files to upload.

Default: `**/*` (= glob pattern for all files and directories within the provided `localRoot`; see below)

### `localRoot`

The local directory whose contents SFTPloy will upload.

Default: `process.cwd()` (= the directory you’re running the CLI in)

### `remoteRoot`

The remote directory where SFTPloy will upload the contents to.

Default: `/`

### `exclude`

Certain files (matching the respective glob patterns) that shall be ignored by SFTPloy. In most cases, you may want to exclude your `.git` directory or directories like `node_modules`.

If you’re using an array of files instead of a glob pattern within the `files` option, `exclude` will be ignored.

#### Examples

```shell
$ sftploy --exclude="*.jpg" --exclude="*.png" --exclude="node_modules/**"
```

```json
{
  "exclude": ["*.jpg", "*.png"]
}
```

### `concurrency`

The number of connections used to upload files in parallel. They are opened one after another, and if the server refuses any but the first, the remaining files are uploaded over the connections that are already open.

Default: `4`

### `retries`

How often connecting is retried when the server drops the connection before the handshake, e.g. because too many connections are being opened at once (OpenSSH `MaxStartups` and `PerSourcePenalties`). Other errors, such as failed authentication, are not retried.

Default: `3`

### `retryDelay`

The delay before the first retry in milliseconds, which is doubled for each further one.

Default: `1000`

### `delete`

Whether SFTPloy shall remove remote files and directories within `remoteRoot` that don’t exist locally (anymore), e.g. assets of a previous build. Files matching `exclude` (and files not matching `files`) are kept, so `exclude` can be used to protect files that are only on the server, like user uploads. Stale files are removed after all uploads finished.

`delete` can’t be combined with an array of files within the `files` option.

Default: `false`

```shell
$ sftploy --delete --exclude="uploads/**"
```

### `dryRun`

Lists the files that would be uploaded and (with `delete`) the files that would be removed, without changing anything on the server. A connection is still established to check the credentials and to look for stale files.

Default: `false`

```shell
$ sftploy --delete --dry-run
```

### `verbose` (CLI only)

Lists each file and directory as soon as it’s been uploaded or deleted.

```shell
$ sftploy --verbose
```

When using the API, pass an `onProgress` callback instead, which receives an object with `type` (`upload` or `delete`) and the `path` relative to `remoteRoot`.

## Changelog

- 1.1.0
  - Retry connecting when the server drops the connection before the handshake (`retries`, `retryDelay`)
  - Open the connections for parallel uploads one after another, and continue with fewer connections if the server refuses further ones
- 1.0.0
  - Rewrite in TypeScript, published as an ES module including type definitions
  - Require Node.js 22.22.2+, 24.15.0+ or 26+
  - Replace the unmaintained `scp2` with `ssh2-sftp-client`
  - Remove dependencies with known vulnerabilities (`nconf`, `inquirer`, `glob`, …)
  - Upload files over several connections in parallel (`concurrency`)
  - Add `delete` option to remove stale remote files
  - Add `dryRun` option
  - Add progress output (`onProgress`, `--verbose`)
  - Add `--help` and `--version`
  - Create parent directories of explicitly listed files
  - Validate the port and other numeric options
  - The returned promise resolves with the uploaded files, created directories and deleted entries
  - Environment variables now take precedence over `sftploy.json`
  - Relative `remoteRoot` paths are no longer resolved against the local working directory
  - Parameters may be passed in kebab case
- 0.0.3
  - Include dot files during deployments
- 0.0.2
  - Add shebang
  - Update dependencies
- 0.0.1
  - Initial version

## License

Copyright (c) 2016 [Thomas Rasshofer](https://thomasrasshofer.com/)  
Licensed under the MIT license.

See LICENSE for more info.

## Contributors

- [@rasshofer](https://github.com/rasshofer)
- [@roperzh](https://github.com/roperzh)
