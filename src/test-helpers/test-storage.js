/*
 * CDP Migration
 * New file in bng-app-backend: puts files into the Azurite the storage tests
 *   read from
 */

import { randomUUID } from 'node:crypto'
import {
  BlobServiceClient,
  StorageSharedKeyCredential
} from '@azure/storage-blob'
import { config } from '#/config.js'

// A client of its own, made with Azure's SDK, so what a test puts into
// storage doesn't depend on the code under test. Uses the Azurite that
// scripts/integration-test.sh starts.
const testBlobServiceClient = () => {
  const { account, accessKey, blobServiceUrl } = config.get('azureStorage')
  if (!accessKey) {
    throw new Error(
      'AZURE_STORAGE_ACCESS_KEY is not set. Run the integration tests with npm run test:integration, which sets it'
    )
  }
  return new BlobServiceClient(
    blobServiceUrl,
    new StorageSharedKeyCredential(account, accessKey),
    // No retries, so storage that can't be reached fails at once with the
    // connection error, not later with a Jest timeout
    { retryOptions: { maxTries: 1 } }
  )
}

// Makes a container with a random name, so tests don't see each other's
// files. Returns its name.
export const createTestContainer = async () => {
  const containerName = `test-${randomUUID()}`
  await testBlobServiceClient().createContainer(containerName)
  return containerName
}

// Puts a file with the given contents (a Buffer) into storage
export const putTestFile = async (containerName, blobName, contents) => {
  await testBlobServiceClient()
    .getContainerClient(containerName)
    .getBlockBlobClient(blobName)
    .uploadData(contents)
}
