/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/connectors-lib/src/helpers/azure-storage.js
 * Changes in bng-service-migration: None
 * Changes when moved: blob client only, no storage queue client; settings
 *   read from config in place of process.env; client made on first use,
 *   not on import; fails with a clear error if the account or key is not set
 */

import {
  BlobServiceClient,
  StorageSharedKeyCredential
} from '@azure/storage-blob'
import { config } from '#/config.js'

let blobServiceClient

// Made on first use, not when this file is imported, so the service starts
// without storage settings: on CDP, until storage moves to S3, and in tests.
const initialiseBlobServiceClient = () => {
  const { account, accessKey, blobServiceUrl } = config.get('azureStorage')
  // Without these, the credential fails with an unclear TypeError, and a
  // missing account would make the address https://null.blob.core.windows.net
  if (!account) {
    throw new Error('AZURE_STORAGE_ACCOUNT is not set')
  }
  if (!accessKey) {
    throw new Error('AZURE_STORAGE_ACCESS_KEY is not set')
  }
  const azureBlobStorageUrl =
    blobServiceUrl || `https://${account}.blob.core.windows.net`

  // TO DO - Switch to DefaultAzureCredential with managed identity.
  return new BlobServiceClient(
    azureBlobStorageUrl,
    new StorageSharedKeyCredential(account, accessKey)
  )
}

const getBlobServiceClient = () => {
  blobServiceClient ??= initialiseBlobServiceClient()
  return blobServiceClient
}

export { getBlobServiceClient }
