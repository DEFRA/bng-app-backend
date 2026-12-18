/*
 * CDP Migration
 * New file in bng-app-backend: tests the send function that replaces the
 *   Azure Functions Service Bus output binding, without a Service Bus
 */

import { config } from '#/config.js'
import { closeServiceBusClient, sendToQueue } from '#/messaging/service-bus.js'

// Azure's client isn't mocked. These tests cover what happens before any
// connection is made. Sending to a real Service Bus is checked end to end
// with the emulator.
describe('Sending to Service Bus', () => {
  beforeEach(() => {
    // Not set on CDP, where there is no route to Service Bus
    config.set('serviceBus.connectionString', null)
  })

  test('Should fail with a clear error if there is no connection string', async () => {
    await expect(
      sendToQueue('ne.bng.landowner.inbound', { mock: 'message' })
    ).rejects.toThrow('SERVICE_BUS_CONNECTION_STRING is not set')
  })

  test('Should close safely when no client was made', async () => {
    await expect(closeServiceBusClient()).resolves.toBeUndefined()
  })
})
