/*
 * CDP Migration
 * New file in bng-app-backend: replaces the Azure Functions Service Bus
 *   output binding
 */

import { ServiceBusClient } from '@azure/service-bus'
import { config } from '#/config.js'

// Sends submitted applications to Natural England's Service Bus queues, as the
// Process*Application functions' output bindings do today. Goes at the move to
// SNS.

let client

// Made on first use, not when this file is imported, so the service starts
// without a connection string: on CDP, where there is no route to Service Bus,
// and in tests.
const getClient = () => {
  const connectionString = config.get('serviceBus.connectionString')
  if (!connectionString) {
    throw new Error('SERVICE_BUS_CONNECTION_STRING is not set')
  }
  client ??= new ServiceBusClient(connectionString)
  return client
}

// Given an object, the library sends the bytes of JSON.stringify(message);
// given a string, it would send it as a JSON string, in quotes. It sets no
// content type of its own, so text/plain is set here, as the Azure Functions
// host sets it. The JSON is the same as the host sends, but not the same
// bytes: the host lays it out over several lines and writes some numbers
// differently (1E-07 for 1e-7).
const sendToQueue = async (queueName, message) => {
  const sender = getClient().createSender(queueName)
  try {
    await sender.sendMessages({ body: message, contentType: 'text/plain' })
  } finally {
    await sender.close()
  }
}

const closeServiceBusClient = async () => {
  await client?.close()
  client = undefined
}

export { sendToQueue, closeServiceBusClient }
