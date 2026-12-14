# SFTPloy & FTPloy

> Simple (CLI) tools to deploy stuff via SFTP and FTP

[![CI](https://github.com/rasshofer/sftploy/actions/workflows/ci.yml/badge.svg)](https://github.com/rasshofer/sftploy/actions/workflows/ci.yml)

This repository contains the following packages:

| Package                            | Version                                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| [sftploy](packages/sftploy#readme) | [![npm](https://img.shields.io/npm/v/sftploy.svg)](https://www.npmjs.com/package/sftploy) |
| [ftploy](packages/ftploy#readme)   | [![npm](https://img.shields.io/npm/v/ftploy.svg)](https://www.npmjs.com/package/ftploy)   |

## Development

```shell
pnpm install
pnpm test
pnpm run build
```

The integration tests run against SFTP, FTP and FTPS servers in Docker:

```shell
pnpm run test:servers
pnpm run test:integration
docker compose down
```

## License

Copyright (c) 2016 [Thomas Rasshofer](https://thomasrasshofer.com/)  
Licensed under the MIT license.

See LICENSE for more info.
