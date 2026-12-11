// New file, connects to CDP's Postgres, in place of the Azure connection in
// bng-service-migration

import Pool from 'pg-pool'
import { Signer } from '@aws-sdk/rds-signer'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'

// Based on the Hapi plugin in CDP's relational database docs. One pool for
// the whole service, available as server.pg and request.pg.

// Replace each connection after 10 minutes, as CDP's docs advise. RDS only
// checks the login token when a connection is made, and each new connection
// gets a new token.
const maxLifetimeSeconds = 10 * 60

// CDP advise keeping a few connections and querying every 1-5 minutes, because
// the first query after a quiet spell can take several seconds. pg-pool's min
// doesn't open connections: it only stops idle ones being closed while there
// are this many or fewer. The SELECT 1 keeps one in use.
const minConnections = 2
const idleTimeoutMillis = 30 * 1000
const keepAliveIntervalMillis = 60 * 1000

// Without a limit, a query waits forever when the database can't be reached or
// every connection is busy. The same values as land-grants-api.
const connectionTimeoutMillis = 10 * 1000
const tcpKeepAliveInitialDelayMillis = 10 * 1000

function createPasswordProvider(options, logger) {
  if (options.iamAuthentication) {
    return async () => {
      logger.debug('Requesting a new RDS login token')
      const signer = new Signer({
        region: options.region,
        hostname: options.host,
        port: options.port,
        username: options.user,
        credentials: fromNodeProviderChain()
      })
      return signer.getAuthToken()
    }
  }

  return () => options.localPassword
}

export const postgres = {
  plugin: {
    name: 'postgres',
    version: '1.0.0',
    async register(server, options) {
      server.logger.info('Setting up Postgres')

      const pool = new Pool({
        host: options.host,
        port: options.port,
        user: options.user,
        password: createPasswordProvider(options, server.logger),
        database: options.database,
        maxLifetimeSeconds,
        min: minConnections,
        idleTimeoutMillis,
        connectionTimeoutMillis,
        keepAlive: true,
        keepAliveInitialDelayMillis: tcpKeepAliveInitialDelayMillis,
        // The secureContext plugin, registered before this one, has loaded
        // the RDS certificates. The local database doesn't use TLS. ssl is
        // always set, because pg reads PGSSLMODE when it is left out.
        ssl: options.ssl ? { secureContext: server.secureContext } : false
      })

      // Without a listener, an error on an idle connection (for example the
      // database restarting) would crash the service
      pool.on('error', (error) => {
        server.logger.error(error, 'Postgres connection error')
      })

      let keepAlive

      // Connect in onPreStart, when every plugin has registered, not here.
      // If a plugin registered after this one threw, nothing could stop the
      // server, so an open connection would stop Node exiting.
      server.ext('onPreStart', async () => {
        // Check the connection, as CDP's example does, so wrong settings stop
        // the service starting instead of showing up later
        await pool.query('SELECT 1')
        server.logger.info('Connected to Postgres')

        keepAlive = setInterval(() => {
          pool.query('SELECT 1').catch((error) => {
            server.logger.warn(error, 'Postgres keep-alive query failed')
          })
        }, keepAliveIntervalMillis)
        // Don't let the timer alone keep Node running
        keepAlive.unref()
      })

      // onPostStop, not the 'stop' event: server.stop() waits for it
      server.ext('onPostStop', async () => {
        clearInterval(keepAlive)
        await pool.end()
      })

      server.decorate('server', 'pg', pool)
      server.decorate('request', 'pg', pool)
    }
  }
}
