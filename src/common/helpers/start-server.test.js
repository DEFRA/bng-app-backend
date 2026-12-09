import hapi from '@hapi/hapi'

// The server checks its Postgres connection when it starts; these tests don't
// need a database. A plain class, not a jest.fn, so resetMocks leaves it alone.
jest.mock(
  'pg-pool',
  () =>
    class FakePool {
      query = async () => ({ rows: [] })
      end = async () => {}
      on() {}
    }
)

describe('#startServer', () => {
  let createServerSpy
  let hapiServerSpy
  let startServerImport
  let createServerImport
  let server

  beforeAll(async () => {
    process.env.PORT = '3098'
    createServerImport = await import('#/server.js')
    startServerImport = await import('./start-server.js')
  })

  beforeEach(() => {
    createServerSpy = jest.spyOn(createServerImport, 'createServer')
    hapiServerSpy = jest.spyOn(hapi, 'server')
  })

  afterAll(async () => {
    await server?.stop()
  })

  describe('When server starts', () => {
    test('Should start up server as expected', async () => {
      server = await startServerImport.startServer()

      expect(createServerSpy).toHaveBeenCalled()
      expect(hapiServerSpy).toHaveBeenCalled()
    })
  })

  describe('When server start fails', () => {
    test('Should log failed startup message', async () => {
      createServerSpy.mockRejectedValue(new Error('Server failed to start'))

      await expect(startServerImport.startServer()).rejects.toThrow(
        'Server failed to start'
      )
    })
  })
})
