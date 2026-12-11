# bng-app-backend

Core delivery platform Node.js Backend Template.

- [Requirements](#requirements)
  - [Node.js](#nodejs)
  - [Gitleaks](#gitleaks)
  - [ShellCheck](#shellcheck)
- [Local development](#local-development)
  - [Setup](#setup)
  - [Development](#development)
  - [Testing](#testing)
  - [Production](#production)
  - [Npm scripts](#npm-scripts)
  - [Update dependencies](#update-dependencies)
  - [Formatting](#formatting)
    - [Windows prettier issue](#windows-prettier-issue)
  - [Postgres](#postgres)
- [API endpoints](#api-endpoints)
- [Development helpers](#development-helpers)
  - [Proxy](#proxy)
- [Docker](#docker)
  - [Development image](#development-image)
  - [Production image](#production-image)
  - [Docker Compose](#docker-compose)
  - [Dependabot](#dependabot)
  - [SonarCloud](#sonarcloud)
- [Licence](#licence)
  - [About the licence](#about-the-licence)

## Requirements

### Node.js

Please install [Node.js](http://nodejs.org/) `>= v24` and [npm](https://nodejs.org/) `>= v11`. You will find it
easier to use the Node Version Manager [nvm](https://github.com/creationix/nvm)

To use the correct version of Node.js for this application, via nvm:

```bash
cd bng-app-backend
nvm use
```

### Gitleaks

The pre-commit git hook runs [Gitleaks](https://github.com/gitleaks/gitleaks) to stop secrets being committed. Install
it from the [Gitleaks releases page](https://github.com/gitleaks/gitleaks/releases), or with a package manager such as
Homebrew (`brew install gitleaks`). It needs version 8.19 or later.

If Gitleaks reports something that is not a secret, add it to the allowlist in `.gitleaks.toml`.

### ShellCheck

The pre-commit git hook and the pull request checks run [ShellCheck](https://www.shellcheck.net/) on the shell scripts
(`npm run lint:shell`). Install it with a package manager, for example `apt install shellcheck` or
`brew install shellcheck`. GitHub's Ubuntu runners already have it.

If a warning is a false alarm, disable it for that line with a `# shellcheck disable=SCxxxx` comment, with a comment
saying why it is safe.

## Local development

### Setup

Install application dependencies:

```bash
npm install
```

### Git hooks

Install git hooks (optional)

```bash
npm run setup:husky
```

Run this once after `npm install`. `.npmrc` sets `ignore-scripts=true`, so npm won't set up the hooks for you.

### Development

To run the application in `development` mode run:

```bash
npm run dev
```

### Testing

There are two groups of tests:

- **Unit tests** (`*.test.js`) mock the database and storage, so they need nothing else running.
- **Integration tests** (`*.integration.test.js`) run against real services: PostGIS, to check the SQL against the
  schema, and Azurite, to check reading files from Azure blob storage.

| Command                    | Runs                                 | Needs Docker |
| :------------------------- | :----------------------------------- | :----------- |
| `npm run test:unit`        | The unit tests                       | No           |
| `npm run test:integration` | The integration tests                | Yes          |
| `npm test`                 | Both, as the pull request check does | Yes          |
| `npm run test:watch`       | The unit tests, again on each change | No           |

`npm test` and `npm run test:integration` use `scripts/integration-test.sh`. It starts Azurite and a test database from
`compose.yml` with the changes in `compose.test.yml`, applies `changelog/` with Liquibase (boundary data included), runs
the tests, then removes them. Each run gets its own Compose project, network and free ports chosen by Docker, so it
doesn't touch the development database on 5432 or Azurite on 10010, and several runs can happen at once. The pre-commit
hook runs the unit tests only.

The Azurite tests need Azurite's key in `.env` (see "Azure blob storage"). The GitHub workflows get it from the
repository secret `AZURE_STORAGE_TEST_ACCESS_KEY`, which holds the same published key. Without that secret, the Azurite
tests fail there, and so does publishing.

### Production

To mimic the application running in `production` mode locally run:

```bash
npm start
```

### Npm scripts

All available Npm scripts can be seen in [package.json](./package.json).
To view them in your command line run:

```bash
npm run
```

### Update dependencies

To update dependencies use [npm-check-updates](https://github.com/raineorshine/npm-check-updates):

> The following script is a good start. Check out all the options on
> the [npm-check-updates](https://github.com/raineorshine/npm-check-updates)

```bash
ncu --interactive --format group
```

### xlsx

`@defra/bng-metric-service` reads metric files with `xlsx`, which isn't on the npm registry: its makers publish it only
from `cdn.sheetjs.com`. npm 12 refuses packages from outside the registry unless they're named in our own
`package.json`, so `xlsx` is listed there too, with the same URL as the metric package asks for, and `.npmrc` sets
`allow-remote=root`. Any other package that asks for a URL is still refused.

When updating `@defra/bng-metric-service`, check which `xlsx` URL its `package.json` asks for, and change ours to
match. If they differ, npm installs a second copy for the metric package, and refuses it.

### Formatting

#### Windows prettier issue

If you are having issues with formatting of line breaks on Windows update your global git config by running:

```bash
git config --global core.autocrlf false
```

### Postgres

The service connects to Postgres with the plugin in `src/plugins/postgres.js`, based on the one in CDP's docs. Routes
use the pool as `request.pg`.

| Variable                | On CDP                                         | Locally                                  |
| :---------------------- | :--------------------------------------------- | :--------------------------------------- |
| `DB_HOST`               | The database's writer endpoint                 | `localhost`, or `postgis` inside Compose |
| `DB_PORT`               | `5432`                                         | `5432`                                   |
| `DB_DATABASE`           | `bng_app_backend`                              | `bng_app_backend`                        |
| `DB_USER`               | `bng_app_backend`                              | `bng_app_backend`                        |
| `DB_IAM_AUTHENTICATION` | `true`: logs in with a token from RDS          | `false`                                  |
| `DB_LOCAL_PASSWORD`     | Not used                                       | `password`, as set in `compose.yml`      |
| `DB_SSL`                | `true`: TLS with the certificates CDP provides | `false`                                  |

`DB_IAM_AUTHENTICATION` and `DB_SSL` are on by default when `NODE_ENV` is `production`. The service runs `SELECT 1`
when it starts, and doesn't start if that fails. To run the service with `npm run dev` against the Compose database,
start the database first (`docker compose up -d liquibase`) and set `DB_LOCAL_PASSWORD=password`, for example in
`.env`.

### Azure blob storage

`/api/processtrustedfile` reads uploaded metric files from Azure blob storage, where BNG's webapp puts them, until
storage moves to S3. The code is in `src/storage/`. Locally, Compose runs Azurite, Microsoft's blob storage emulator.

| Variable                   | Locally                                                       |
| :------------------------- | :------------------------------------------------------------ |
| `AZURE_STORAGE_ACCOUNT`    | `devstoreaccount1`, set in `compose.yml`                      |
| `AZURE_STORAGE_ACCESS_KEY` | Azurite's well-known key, in `.env`                           |
| `AZURE_BLOB_SERVICE_URL`   | `http://azurite:10000/devstoreaccount1`, set in `compose.yml` |

Compose publishes Azurite on port 10010, not Azurite's usual 10000, so it can run alongside old BNG's local Azurite.

The key is the same for every Azurite, and published by Microsoft in
[Connect to Azurite](https://learn.microsoft.com/azure/storage/common/storage-connect-azurite#use-a-well-known-storage-account-and-key).
It is kept out of the repo because it looks like a real key to the secret scanner. Put it in `.env` before starting
Compose, which reads `.env` for the `${...}` values in `compose.yml`:

```bash
AZURE_STORAGE_ACCESS_KEY=<the account key from the page above>
```

Without it, the service still starts, but can't read files from Azurite.

To run the service with `npm run dev` against the Compose Azurite, start Azurite first (`docker compose up -d azurite`)
and put all three variables in `.env`, since `compose.yml` only sets the account and address for the service inside
Compose:

```bash
AZURE_STORAGE_ACCOUNT=devstoreaccount1
AZURE_STORAGE_ACCESS_KEY=<the account key from the page above>
AZURE_BLOB_SERVICE_URL=http://localhost:10010/devstoreaccount1
```

### Azure Service Bus

The submit routes (`/api/processapplication`, `/api/processdeveloperapplication`,
`/api/processcreditspurchaseapplication` and `/api/processcombinedcaseapplication`) send each submitted application to
one of Natural England's Service Bus queues, until the move to SNS. The code is in `src/messaging/`.

| Route                                    | Queue                      |
| :--------------------------------------- | :------------------------- |
| `/api/processapplication`                | `ne.bng.landowner.inbound` |
| `/api/processdeveloperapplication`       | `ne.bng.developer.inbound` |
| `/api/processcreditspurchaseapplication` | `ne.bng.order.inbound`     |
| `/api/processcombinedcaseapplication`    | `ne.bng.combined.inbound`  |

The connection string is `SERVICE_BUS_CONNECTION_STRING`. On CDP it isn't set, so submissions fail there until the
move to SNS. The service still starts without it.

Locally, Compose runs Microsoft's
[Service Bus emulator](https://learn.microsoft.com/azure/service-bus-messaging/overview-emulator), with the SQL Server it
uses for storage. `compose/servicebus-emulator/Config.json` declares the four queues. SQL Server needs about 2 GB of
memory.

Both are Microsoft software with their own licence terms: the
[emulator's](https://github.com/Azure/azure-service-bus-emulator-installer/blob/main/EMULATOR_EULA.txt) and
[SQL Server's](https://go.microsoft.com/fwlink/?LinkId=746388). To accept them, and to set the SQL Server password
(upper and lower case letters, digits and symbols), put these in `.env` before starting Compose:

```bash
ACCEPT_EULA=Y
MSSQL_SA_PASSWORD=<a password of your own>
```

Without them, the emulator and SQL Server stop straight away; the rest of Compose still runs, but submissions fail.

The emulator takes up to a minute to start; until then, submissions fail. It keeps nothing when it restarts, and
messages expire after an hour. Nothing reads the queues locally. Compose publishes it on this machine only, on ports
5673 (AMQP) and 5301 (health check), not the usual 5672 and 5300, so it can run alongside old BNG's emulator.

`compose.yml` sets the connection string for the service inside Compose. The emulator's key is the same for every
emulator, and published by Microsoft in
[Test locally with the emulator](https://learn.microsoft.com/azure/service-bus-messaging/test-locally-with-service-bus-emulator#choosing-the-right-connection-string)
(the `SharedAccessKey` value). It is kept out of the repo because it looks like a real key to a secret scanner. Put it
in `.env`:

```bash
SERVICE_BUS_EMULATOR_KEY=<the SharedAccessKey value from the page above>
```

To run the service with `npm run dev` against the Compose emulator, also put the whole connection string in `.env`,
with `localhost:5673` as the endpoint, since `compose.yml` only sets it for the service inside Compose:

```bash
SERVICE_BUS_CONNECTION_STRING=Endpoint=sb://localhost:5673;SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=<the key>;UseDevelopmentEmulator=true;
```

## API endpoints

| Endpoint       | Description |
| :------------- | :---------- |
| `GET: /health` | Health      |

## Development helpers

### Proxy

We are using forward-proxy which is set up by default. Services are automatically configured with the proxy environment variables when deployed.

Node.js 24 uses these variables to route outbound HTTP(S) requests through the proxy:

NODE_USE_ENV_PROXY=1
HTTPS_PROXY=...
NO_PROXY=...

No additional proxy configuration is required in the service.

## Docker

Build:

```bash
docker build --no-cache --tag bng-app-backend .
```

Run:

```bash
docker run -e PORT=3001 -p 3001:3001 bng-app-backend
```

### Docker Compose

A local environment with:

- Floci for AWS services (S3, SQS, SNS etc)
- Redis
- Postgres with PostGIS, and Liquibase, which applies `changelog/` to it
- Azurite for Azure blob storage, until storage moves to S3 (needs `.env`: see "Azure blob storage")
- This service.
- A commented out frontend example.

Liquibase loads the England boundary data, so unzip it first:

```bash
npm run db:unzip-boundary-data
docker compose up --build -d
```

Liquibase runs each time the stack starts, and skips changesets it has already applied. The database is kept in the
`postgis-data` volume; `docker compose down --volumes` removes it.

Mock AWS resources can be created when Floci starts up by editing the scripts in `./compose/floci/start.d/`.

### Dependabot

We have added an example dependabot configuration file to the repository. You can enable it by renaming
the [.github/example.dependabot.yml](.github/example.dependabot.yml) to `.github/dependabot.yml`

### SonarCloud

Instructions for setting up SonarCloud can be found in [sonar-project.properties](./sonar-project.properties)

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3

### About the licence

The Open Government Licence (OGL) was developed by the Controller of Her Majesty's Stationery Office (HMSO) to enable
information providers in the public sector to license the use and re-use of their information under a common open
licence.

It is designed to encourage use and re-use of information freely and flexibly, with only a few conditions.
