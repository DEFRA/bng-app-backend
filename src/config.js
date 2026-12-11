import convict from 'convict'
import convictFormatWithValidator from 'convict-format-with-validator'

convict.addFormats(convictFormatWithValidator)

const isProduction = process.env.NODE_ENV === 'production'
const isTest = process.env.NODE_ENV === 'test'

export const config = convict({
  serviceVersion: {
    doc: 'The service version, this variable is injected into your docker container in CDP environments',
    format: String,
    nullable: true,
    default: null,
    env: 'SERVICE_VERSION'
  },
  host: {
    doc: 'The IP address to bind',
    format: 'ipaddress',
    default: '0.0.0.0',
    env: 'HOST'
  },
  port: {
    doc: 'The port to bind',
    format: 'port',
    default: 3001,
    env: 'PORT'
  },
  serviceName: {
    doc: 'Api Service Name',
    format: String,
    default: 'bng-app-backend'
  },
  cdpEnvironment: {
    doc: 'The CDP environment the app is running in. With the addition of "local" for local development',
    format: [
      'local',
      'infra-dev',
      'management',
      'dev',
      'test',
      'perf-test',
      'ext-test',
      'prod'
    ],
    default: 'local',
    env: 'ENVIRONMENT'
  },
  log: {
    isEnabled: {
      doc: 'Is logging enabled',
      format: Boolean,
      default: !isTest,
      env: 'LOG_ENABLED'
    },
    level: {
      doc: 'Logging level',
      format: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
      default: 'info',
      env: 'LOG_LEVEL'
    },
    format: {
      doc: 'Format to output logs in',
      format: ['ecs', 'pino-pretty'],
      default: isProduction ? 'ecs' : 'pino-pretty',
      env: 'LOG_FORMAT'
    },
    redact: {
      doc: 'Log paths to redact',
      format: Array,
      default: isProduction
        ? ['req.headers.authorization', 'req.headers.cookie', 'res.headers']
        : ['req', 'res', 'responseTime']
    }
  },
  awsRegion: {
    doc: 'AWS region',
    format: String,
    default: 'eu-west-2',
    env: 'AWS_REGION'
  },
  postgres: {
    host: {
      doc: 'Postgres host: the writer endpoint on CDP',
      format: String,
      default: 'localhost',
      env: 'DB_HOST'
    },
    port: {
      doc: 'Postgres port',
      format: 'port',
      default: 5432,
      env: 'DB_PORT'
    },
    database: {
      doc: 'Postgres database',
      format: String,
      default: 'bng_app_backend',
      env: 'DB_DATABASE'
    },
    user: {
      doc: 'Postgres user',
      format: String,
      default: 'bng_app_backend',
      env: 'DB_USER'
    },
    iamAuthentication: {
      doc: 'Log in to Postgres with an IAM token from RDS. Off for local development',
      format: Boolean,
      default: isProduction,
      env: 'DB_IAM_AUTHENTICATION'
    },
    localPassword: {
      doc: 'Postgres password for local development, used when iamAuthentication is off',
      format: String,
      default: '',
      sensitive: true,
      env: 'DB_LOCAL_PASSWORD'
    },
    ssl: {
      doc: 'Connect to Postgres with TLS, using the certificates loaded by secureContext. Off for local development',
      format: Boolean,
      default: isProduction,
      env: 'DB_SSL'
    }
  },
  azureStorage: {
    account: {
      doc: 'Azure storage account that holds the uploaded files. Read until storage moves to S3',
      format: String,
      nullable: true,
      default: null,
      env: 'AZURE_STORAGE_ACCOUNT'
    },
    accessKey: {
      doc: 'Access key for the Azure storage account',
      format: String,
      nullable: true,
      default: null,
      sensitive: true,
      env: 'AZURE_STORAGE_ACCESS_KEY'
    },
    blobServiceUrl: {
      doc: 'Azure blob storage address. Defaults to the account address in Azure; set for Azurite',
      format: String,
      nullable: true,
      default: null,
      env: 'AZURE_BLOB_SERVICE_URL'
    }
  },
  serviceBus: {
    connectionString: {
      doc: "Connection string for Natural England's Service Bus, where submitted applications are sent until the move to SNS. Not set on CDP",
      format: String,
      nullable: true,
      default: null,
      sensitive: true,
      env: 'SERVICE_BUS_CONNECTION_STRING'
    }
  },
  httpProxy: {
    doc: 'HTTP Proxy URL',
    format: String,
    nullable: true,
    default: null,
    env: 'HTTP_PROXY'
  },
  tracing: {
    header: {
      doc: 'CDP tracing header name',
      format: String,
      default: 'x-cdp-request-id',
      env: 'TRACING_HEADER'
    }
  }
})

config.validate({ allowed: 'strict' })
