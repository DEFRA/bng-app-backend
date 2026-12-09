import Hapi from '@hapi/hapi'
import Pool from 'pg-pool'
import { Signer } from '@aws-sdk/rds-signer'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { postgres } from './postgres.js'

const mockQuery = jest.fn()
const mockEnd = jest.fn()
const mockOn = jest.fn()
const mockGetAuthToken = jest.fn()

jest.mock('pg-pool', () =>
  jest.fn().mockImplementation(() => ({
    query: mockQuery,
    end: mockEnd,
    on: mockOn
  }))
)
jest.mock('@aws-sdk/rds-signer', () => ({
  Signer: jest.fn().mockImplementation(() => ({
    getAuthToken: mockGetAuthToken
  }))
}))
jest.mock('@aws-sdk/credential-providers', () => ({
  fromNodeProviderChain: jest.fn().mockReturnValue('mock-credentials')
}))

const options = {
  host: 'db.example.com',
  port: 5432,
  database: 'bng_app_backend',
  user: 'bng_app_backend',
  iamAuthentication: false,
  localPassword: 'local-password',
  ssl: false,
  region: 'eu-west-2'
}

const mockSecureContext = { name: 'secure context' }
const mockLogger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
}

async function createTestServer(pluginOptions = {}) {
  const server = Hapi.server()
  server.decorate('server', 'logger', mockLogger)
  server.decorate('server', 'secureContext', mockSecureContext)
  await server.register({
    plugin: postgres.plugin,
    options: { ...options, ...pluginOptions }
  })
  return server
}

function poolOptions() {
  return Pool.mock.calls[0][0]
}

describe('#postgres', () => {
  let server

  beforeEach(() => {
    mockQuery.mockResolvedValue({ rows: [] })
    mockEnd.mockResolvedValue()
  })

  afterEach(async () => {
    await server?.stop()
    server = undefined
    jest.useRealTimers()
  })

  test('Should make one pool, available as server.pg and request.pg', async () => {
    server = await createTestServer()
    server.route({
      method: 'GET',
      path: '/test',
      handler: (request) => ({ samePool: request.pg === server.pg })
    })

    const { result } = await server.inject('/test')

    expect(Pool).toHaveBeenCalledTimes(1)
    expect(server.pg).toBe(Pool.mock.results[0].value)
    expect(result).toEqual({ samePool: true })
  })

  test('Should connect with the pool settings CDP advise', async () => {
    server = await createTestServer()

    expect(poolOptions()).toEqual(
      expect.objectContaining({
        host: 'db.example.com',
        port: 5432,
        database: 'bng_app_backend',
        user: 'bng_app_backend',
        maxLifetimeSeconds: 600,
        min: 2,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000
      })
    )
  })

  describe('Start-up check', () => {
    test('Should not connect when the plugin is registered', async () => {
      server = await createTestServer()

      expect(mockQuery).not.toHaveBeenCalled()
    })

    test('Should run SELECT 1 when the server starts', async () => {
      server = await createTestServer()
      await server.initialize()

      expect(mockQuery).toHaveBeenCalledTimes(1)
      expect(mockQuery).toHaveBeenCalledWith('SELECT 1')
      expect(mockLogger.info).toHaveBeenCalledWith('Connected to Postgres')
    })

    test('Should fail to start when the database cannot be reached', async () => {
      const error = new Error('Connection refused')
      mockQuery.mockRejectedValue(error)
      server = await createTestServer()

      await expect(server.initialize()).rejects.toThrow(error)
    })
  })

  describe('Password', () => {
    test('Should use the local password when IAM is off', async () => {
      server = await createTestServer()

      expect(await poolOptions().password()).toBe('local-password')
      expect(Signer).not.toHaveBeenCalled()
    })

    test('Should get an RDS login token when IAM is on', async () => {
      mockGetAuthToken.mockResolvedValue('rds-token')
      server = await createTestServer({ iamAuthentication: true })

      expect(await poolOptions().password()).toBe('rds-token')
      expect(Signer).toHaveBeenCalledWith({
        region: 'eu-west-2',
        hostname: 'db.example.com',
        port: 5432,
        username: 'bng_app_backend',
        credentials: 'mock-credentials'
      })
      expect(fromNodeProviderChain).toHaveBeenCalled()
    })

    test('Should get a new token for each new connection', async () => {
      mockGetAuthToken
        .mockResolvedValueOnce('first-token')
        .mockResolvedValueOnce('second-token')
      server = await createTestServer({ iamAuthentication: true })

      expect(await poolOptions().password()).toBe('first-token')
      expect(await poolOptions().password()).toBe('second-token')
    })
  })

  describe('TLS', () => {
    test('Should use the server secure context when TLS is on', async () => {
      server = await createTestServer({ ssl: true })

      expect(poolOptions().ssl).toEqual({ secureContext: mockSecureContext })
    })

    test('Should not use TLS when TLS is off', async () => {
      server = await createTestServer()

      expect(poolOptions().ssl).toBe(false)
    })
  })

  describe('Keep-alive', () => {
    test('Should run SELECT 1 every minute', async () => {
      jest.useFakeTimers()
      server = await createTestServer()
      await server.initialize()
      mockQuery.mockClear()

      jest.advanceTimersByTime(60 * 1000)
      expect(mockQuery).toHaveBeenCalledTimes(1)
      expect(mockQuery).toHaveBeenCalledWith('SELECT 1')

      jest.advanceTimersByTime(60 * 1000)
      expect(mockQuery).toHaveBeenCalledTimes(2)
    })

    test('Should log a failed keep-alive query, not throw', async () => {
      jest.useFakeTimers()
      const error = new Error('Connection refused')
      server = await createTestServer()
      await server.initialize()
      mockQuery.mockRejectedValue(error)

      // Let the rejected query's catch handler run
      await jest.advanceTimersByTimeAsync(60 * 1000)

      expect(mockLogger.warn).toHaveBeenCalledWith(
        error,
        'Postgres keep-alive query failed'
      )
    })
  })

  test('Should log errors from the pool', async () => {
    server = await createTestServer()
    const error = new Error('Connection terminated')

    const [event, listener] = mockOn.mock.calls[0]
    listener(error)

    expect(event).toBe('error')
    expect(mockLogger.error).toHaveBeenCalledWith(
      error,
      'Postgres connection error'
    )
  })

  test('Should stop the keep-alive and close the pool when the server stops', async () => {
    jest.useFakeTimers()
    server = await createTestServer()
    await server.initialize()
    mockQuery.mockClear()

    await server.stop()
    server = undefined

    expect(mockEnd).toHaveBeenCalledTimes(1)

    jest.advanceTimersByTime(60 * 1000)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  test('Should wait for the pool to close before the server has stopped', async () => {
    let poolClosed = false
    mockEnd.mockImplementation(async () => {
      await new Promise((resolve) => setImmediate(resolve))
      poolClosed = true
    })
    server = await createTestServer()

    await server.stop()
    server = undefined

    expect(poolClosed).toBe(true)
  })
})
