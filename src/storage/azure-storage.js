/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/connectors-lib/src/helpers/azure-storage.js
 * Changes in bng-service-migration: None
 * Changes when moved: blob client only, no storage queue client; settings
 *   read from config in place of process.env; client made on first use,
 *   not on import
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
