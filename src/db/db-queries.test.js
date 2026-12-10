// Copied from bng-service-migration
// packages/azure-functions/Shared/__tests__/db-queries.spec.js
// Changes: removed the bng. schema prefix; left out the tests for the queries
// left out of db-queries.js; removed afterEach mock clean-up (the Jest config
// does it); import replaces require; import path.
import {
  createApplicationReference,
  saveApplicationSession,
  getApplicationCountByContactIdAndOrganisationId,
  getApplicationSessionByReferenceContactIdAndApplicationType,
  getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType,
  isPointInEngland,
  applicationStatuses,
  createCreditsAppReference
} from './db-queries.js'
import * as helpers from './reference-helpers.js'

// These tests compare each query's SQL with a copy, so they can't tell
// whether a query matches the schema: db-queries.db.test.js checks that
// against a real database. They're kept to show BNG's old tests still pass
// on the new code base.

const expectedInsertStatement = `
  INSERT INTO
    application_session (application_reference, application_session)
  VALUES ($1, $2)
  ON CONFLICT (application_reference) DO UPDATE SET
    application_session = EXCLUDED.application_session,
    date_of_expiry_notification = EXCLUDED.date_of_expiry_notification,
    date_modified = now() AT TIME ZONE 'utc'
  RETURNING application_session_id;
`

const expectedGetApplicationCountByContactIdAndOrganisationIdStatement = `
  SELECT
    contact_id,
    COUNT(application_reference) AS application_count
  FROM
    application_reference
  WHERE
    contact_id = $1
    AND (organisation_id = $2 OR $2 IS NULL AND organisation_id IS NULL)
  GROUP BY
    contact_id;
`

const expectedGetApplicationSessionByReferenceContactIdAndApplicationTypeStatement = `
  SELECT
    aps.application_session
  FROM
    application_session aps
      INNER JOIN application_reference ar
        ON aps.application_reference = ar.application_reference
  WHERE
    aps.application_reference = $1
    AND ar.contact_id = $2
    AND ar.application_type = $3;
`

const expectedGetApplicationStatusesByContactIdAndOrganisationIdAndApplicationTypeStatement = `
  (SELECT
    ar.application_reference,
    ar.project_name,
    aps.date_modified,
    '${applicationStatuses.received}' AS application_status
  FROM
    application_reference ar
      INNER JOIN application_status aps
        ON ar.application_reference = aps.application_reference
  WHERE
    ar.contact_id = $1
    AND (organisation_id = $2 OR $2 IS NULL AND organisation_id IS NULL)
    AND ar.application_type = $3::application_type
  UNION
  SELECT
    ar.application_reference,
    ar.project_name,
    aps.date_modified,
    '${applicationStatuses.inProgress}' AS application_status
  FROM
    application_reference ar
      INNER JOIN application_session aps
        ON ar.application_reference = aps.application_reference
  WHERE
    ar.contact_id = $1
    AND (organisation_id = $2 OR $2 IS NULL AND organisation_id IS NULL)
    AND ar.application_type = $3::application_type)
  ORDER BY
    application_status,
    date_modified DESC;
`

describe('Database queries', () => {
  describe('createApplicationReference', () => {
    it('Should be a function', () => {
      expect(typeof createApplicationReference).toBe('function')
    })
  })
  it('Should run db.query with correct script', () => {
    const db = {
      query: (query) => query
    }
    expect(saveApplicationSession(db)).toEqual(expectedInsertStatement)
    expect(getApplicationCountByContactIdAndOrganisationId(db)).toEqual(
      expectedGetApplicationCountByContactIdAndOrganisationIdStatement
    )
    expect(
      getApplicationSessionByReferenceContactIdAndApplicationType(db)
    ).toEqual(
      expectedGetApplicationSessionByReferenceContactIdAndApplicationTypeStatement
    )
    expect(
      getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType(db)
    ).toEqual(
      expectedGetApplicationStatusesByContactIdAndOrganisationIdAndApplicationTypeStatement
    )
    expect(isPointInEngland(db)).toEqual(
      'select fn_is_point_in_england_27700($1, $2)'
    )
  })
  describe('createApplicationReference with retry and random reference string helpers', () => {
    it('Should call helpers when calling createApplicationReference', () => {
      const retrySpy = jest.spyOn(helpers, 'retryDbOperation')
      const randomReferenceStringSpy = jest.spyOn(
        helpers,
        'randomReferenceString'
      )

      const db = {
        query: (query) => query
      }
      createApplicationReference(db, [])
      expect(retrySpy).toHaveBeenCalledTimes(1)
      expect(randomReferenceStringSpy).toHaveBeenCalledTimes(2)
    })
    it('Should call helpers when calling createCreditsAppReference', () => {
      const retrySpy = jest.spyOn(helpers, 'retryDbOperation')
      const randomReferenceStringSpy = jest.spyOn(
        helpers,
        'randomReferenceString'
      )

      const db = {
        query: (query) => query
      }
      createCreditsAppReference(db, [])
      expect(retrySpy).toHaveBeenCalledTimes(1)
      expect(randomReferenceStringSpy).toHaveBeenCalledTimes(2)
    })
  })
})
