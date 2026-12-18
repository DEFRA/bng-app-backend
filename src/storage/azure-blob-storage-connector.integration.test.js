/*
 * CDP Migration
 * New file in bng-app-backend: tests downloadStreamIfExists, the part of
 *   BNG's blob connector the backend copies, against Azurite, as BNG's own
 *   connector tests do
 */

import { text } from 'node:stream/consumers'
import { blobStorageConnector } from './azure-blob-storage-connector.js'
import {
  createTestContainer,
  putTestFile
} from '#/test-helpers/test-storage.js'

// Runs against the Azurite started by scripts/integration-test.sh
describe('#blobStorageConnector with Azurite', () => {
  const logger = { warn: jest.fn() }
  let containerName

  beforeAll(async () => {
    containerName = await createTestContainer()
  })

  test('downloadStreamIfExists reads back a file in storage', async () => {
    const blobName = 'mock-session-id/metric-upload/mock-file.txt'
    await putTestFile(
      containerName,
      blobName,
      Buffer.from('mock file contents')
    )

    const response = await blobStorageConnector.downloadStreamIfExists(logger, {
      containerName,
      blobName
    })

    expect(await text(response.readableStreamBody)).toEqual(
      'mock file contents'
    )
    expect(logger.warn).not.toHaveBeenCalled()
  })

  test('downloadStreamIfExists returns nothing for a missing file', async () => {
    const response = await blobStorageConnector.downloadStreamIfExists(logger, {
      containerName,
      blobName: 'mock-session-id/metric-upload/missing-file.txt'
    })

    expect(response).toBeUndefined()
    expect(logger.warn).toHaveBeenCalledWith('Blob does not exist')
  })
})
