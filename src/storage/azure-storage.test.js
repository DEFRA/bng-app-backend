/*
 * CDP Migration
 * New file in bng-app-backend: tests the blob client set-up fails clearly
 *   without storage settings
 */

// Making the client doesn't connect to storage, so no Azurite is needed
describe('Getting the blob service client', () => {
  let config
  let getBlobServiceClient

  beforeEach(async () => {
    // The client is kept once made, so each test loads the file afresh
    jest.resetModules()
    ;({ config } = await import('#/config.js'))
    ;({ getBlobServiceClient } = await import('#/storage/azure-storage.js'))
    // Not set on CDP, where there is no route to Azure storage
    config.set('azureStorage.account', null)
    config.set('azureStorage.accessKey', null)
    config.set('azureStorage.blobServiceUrl', null)
  })

  test('Should fail with a clear error if there is no account', () => {
    config.set('azureStorage.accessKey', 'mock-access-key')

    expect(() => getBlobServiceClient()).toThrow(
      'AZURE_STORAGE_ACCOUNT is not set'
    )
  })

  test('Should fail with a clear error if there is no access key', () => {
    config.set('azureStorage.account', 'mockaccount')

    expect(() => getBlobServiceClient()).toThrow(
      'AZURE_STORAGE_ACCESS_KEY is not set'
    )
  })

  test('Should make a client for the account address when both are set', () => {
    config.set('azureStorage.account', 'mockaccount')
    config.set('azureStorage.accessKey', 'mock-access-key')

    expect(getBlobServiceClient().url).toBe(
      'https://mockaccount.blob.core.windows.net/'
    )
  })
})
