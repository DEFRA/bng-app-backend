/*
 * CDP Migration
 * Copied from bng-service-migration
 * packages/azure-functions/GetApplications/__tests__/index.spec.js
 * Changes in bng-service-migration: tests are async; mocks set with plain
 *   imports, not isolateModulesAsync; checks the queries' arguments; each test
 *   has its own request; failure tests check this function's queries; removed
 *   the "no reference" test, as the function takes no reference; added a test
 *   for a failing query
 * Changes when moved: Hapi's server.inject in place of the fake Azure context;
 *   checks the response is a string labelled as plain text, and the pool the
 *   queries get; `test` in place of `it`
 */

import { createServer } from '#/server.js'
import {
  getApplicationCountByContactIdAndOrganisationId,
  getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
} from '#/db/db-queries.js'
import { databaseError } from '#/test-helpers/postgres.js'

jest.mock('#/db/db-queries.js')

describe('Get Applications', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
  })

  afterAll(async () => {
    await server.stop()
  })

  const postGetApplications = (payload) =>
    server.inject({ method: 'POST', url: '/api/getapplications', payload })

  test('Should get all applications of a particular type associated with a contact ID', async () => {
    const applications = [
      {
        applicationReference: 'mock application reference 1',
        lastUpdated: 'mock last updated 1',
        applicationStatus: 'mock application status 1'
      },
      {
        applicationReference: 'mock application reference 2',
        lastUpdated: 'mock last updated 2',
        applicationStatus: 'mock application status 2'
      }
    ]
    getApplicationCountByContactIdAndOrganisationId.mockResolvedValue({
      rows: [
        {
          contact_id: 'mock contact ID',
          application_count: applications.length
        }
      ]
    })
    getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType.mockResolvedValue(
      {
        rows: [
          {
            application_reference: 'mock application reference 1',
            date_modified: 'mock last updated 1',
            application_status: 'mock application status 1'
          },
          {
            application_reference: 'mock application reference 2',
            date_modified: 'mock last updated 2',
            application_status: 'mock application status 2'
          }
        ]
      }
    )

    const res = await postGetApplications({
      contactId: 'mock contact ID',
      organisationId: 'mock organisation ID',
      applicationType: 'mock application type'
    })

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual(applications)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationCountByContactIdAndOrganisationId
    ).toHaveBeenCalledTimes(1)
    expect(
      getApplicationCountByContactIdAndOrganisationId
    ).toHaveBeenCalledWith(server.pg, [
      'mock contact ID',
      'mock organisation ID'
    ])
    expect(
      getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
    ).toHaveBeenCalledTimes(1)
    expect(
      getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
    ).toHaveBeenCalledWith(server.pg, [
      'mock contact ID',
      'mock organisation ID',
      'mock application type'
    ])
  })

  test('Should get all applications with project name for credits purchase', async () => {
    const applications = [
      {
        projectName: 'mock project name',
        applicationReference: 'mock application reference 1',
        lastUpdated: 'mock last updated 1',
        applicationStatus: 'mock application status 1'
      }
    ]
    getApplicationCountByContactIdAndOrganisationId.mockResolvedValue({
      rows: [
        {
          contact_id: 'mock contact ID',
          application_count: applications.length
        }
      ]
    })
    getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType.mockResolvedValue(
      {
        rows: [
          {
            application_reference: 'mock application reference 1',
            date_modified: 'mock last updated 1',
            application_status: 'mock application status 1',
            project_name: 'mock project name'
          }
        ]
      }
    )

    const res = await postGetApplications({
      contactId: 'mock contact ID',
      applicationType: 'CreditsPurchase'
    })

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual(applications)
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationCountByContactIdAndOrganisationId
    ).toHaveBeenCalledTimes(1)
    expect(
      getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
    ).toHaveBeenCalledWith(server.pg, [
      'mock contact ID',
      undefined,
      'CreditsPurchase'
    ])
  })

  test('Should return an empty list if no applications are associated with a contact ID', async () => {
    getApplicationCountByContactIdAndOrganisationId.mockResolvedValue({
      rows: [{ contact_id: 'mock contact ID', application_count: 0 }]
    })

    const res = await postGetApplications({
      contactId: 'mock contact ID',
      applicationType: 'mock application type'
    })

    expect(res.statusCode).toEqual(200)
    expect(JSON.parse(res.payload)).toEqual([])
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationCountByContactIdAndOrganisationId
    ).toHaveBeenCalledTimes(1)
    expect(
      getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
    ).not.toHaveBeenCalled()
  })

  test('Should fail if no contact ID', async () => {
    const res = await postGetApplications({
      applicationType: 'mock application type'
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationCountByContactIdAndOrganisationId
    ).not.toHaveBeenCalled()
    expect(
      getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
    ).not.toHaveBeenCalled()
  })

  test('Should fail if no application type', async () => {
    const res = await postGetApplications({ contactId: 'mock contact ID' })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({})
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationCountByContactIdAndOrganisationId
    ).not.toHaveBeenCalled()
    expect(
      getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
    ).not.toHaveBeenCalled()
  })

  // Records today's behaviour: a failing query gives a 400 with the database
  // error's details in the body. A database failure isn't the caller's fault,
  // and its details shouldn't leave the service
  test("Should return the database error's details if a query fails", async () => {
    getApplicationCountByContactIdAndOrganisationId.mockRejectedValue(
      databaseError()
    )

    const res = await postGetApplications({
      contactId: 'mock contact ID',
      applicationType: 'mock application type'
    })

    expect(res.statusCode).toEqual(400)
    expect(JSON.parse(res.payload)).toEqual({
      code: 'XX000',
      detail: 'mock database error detail'
    })
    expect(res.headers['content-type']).toEqual('text/plain; charset=utf-8')
    expect(
      getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType
    ).not.toHaveBeenCalled()
  })
})
