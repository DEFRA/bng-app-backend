/*
 * CDP Migration
 * New file in bng-app-backend: starts the server the database tests query
 *   through
 */

import Hapi from '@hapi/hapi'
import { config } from '#/config.js'
import { postgres } from '#/plugins/postgres.js'

// Longer than the plugin's 10 second connection timeout, so a database that
// can't be reached fails with the connection error, not a Jest timeout. Use
// it for the beforeAll that calls startTestDatabaseServer.
export const testDatabaseTimeout = 15000

// A server with only the Postgres plugin, connected to the test database
// started by scripts/integration-test.sh. Initialising it runs the plugin's
// connection check, as starting the service does. Stop it with server.stop().
export const startTestDatabaseServer = async () => {
  const server = Hapi.server()
  server.decorate('server', 'logger', {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn()
  })
  await server.register({
    plugin: postgres.plugin,
    options: config.get('postgres')
  })
  await server.initialize()
  return server
}
