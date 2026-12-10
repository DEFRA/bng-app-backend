// Copied from bng-service-migration
// packages/azure-functions/Shared/db-queries.js
// Changes: removed the bng. schema prefix; left out the queries nothing calls.
import { retryDbOperation, randomReferenceString } from './reference-helpers.js'

const applicationStatuses = Object.freeze({
  inProgress: 'IN PROGRESS',
  received: 'RECEIVED'
})

const insertApplicationSessionStatement = `
  INSERT INTO
    application_session (application_reference, application_session)
  VALUES ($1, $2)
  ON CONFLICT (application_reference) DO UPDATE SET
    application_session = EXCLUDED.application_session,
    date_of_expiry_notification = EXCLUDED.date_of_expiry_notification,
    date_modified = now() AT TIME ZONE 'utc'
  RETURNING application_session_id;
`

const deleteApplicationSessionStatement = `
  DELETE FROM
    application_session
  WHERE
    application_reference = $1;
`
const getApplicationSessionByReferenceContactIdAndApplicationTypeStatement = `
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
const getApplicationCountByContactIdAndOrganisationIdStatement = `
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

const getApplicationStatusesByContactIdAndOrganisationIdAndApplicationTypeStatement = `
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

const insertApplicationStatusStatement = `
  INSERT INTO
    application_status (application_reference, application_status)
  VALUES ($1, $2);
`

const getApplicationStatusStatement = `
  SELECT
    application_status
  FROM
    application_status
  WHERE
    application_reference = $1
  ORDER BY
    date_modified DESC
  LIMIT 1;
`
const updateProjectNameStatement = `
  UPDATE application_reference
  SET project_name = $2
  WHERE application_reference = $1 AND project_name IS DISTINCT FROM $2;
`

const insertApplicationReferenceStatement = `
  INSERT INTO
      application_reference(application_reference, contact_id, application_type, organisation_id)
    VALUES
      ($1, $2, $3, $4)
    RETURNING application_reference;
`

const registrationAppPrefix = 'BNGREG'
const creditsAppPrefix = 'BNGCRD'

const createUniqueApplicationReference = (prefix, db, values) => {
  const firstRandomString = randomReferenceString(5)
  const secondRandomString = randomReferenceString(4)
  const referenceString = `${prefix}-${firstRandomString}-A${secondRandomString}`

  return db.query(insertApplicationReferenceStatement, [
    ...[referenceString],
    ...values
  ])
}

const createApplicationReference = (db, values) =>
  retryDbOperation(createUniqueApplicationReference, [
    registrationAppPrefix,
    db,
    values
  ])

const saveApplicationSession = (db, values) =>
  db.query(insertApplicationSessionStatement, values)

const deleteApplicationSession = (db, values) =>
  db.query(deleteApplicationSessionStatement, values)

const getApplicationCountByContactIdAndOrganisationId = (db, values) =>
  db.query(getApplicationCountByContactIdAndOrganisationIdStatement, values)

const getApplicationSessionByReferenceContactIdAndApplicationType = (
  db,
  values
) =>
  db.query(
    getApplicationSessionByReferenceContactIdAndApplicationTypeStatement,
    values
  )

const getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType = (
  db,
  values
) =>
  db.query(
    getApplicationStatusesByContactIdAndOrganisationIdAndApplicationTypeStatement,
    values
  )

const isPointInEngland = (db, values) =>
  db.query('select fn_is_point_in_england_27700($1, $2)', values)

const insertApplicationStatus = (db, values) =>
  db.query(insertApplicationStatusStatement, values)

const getApplicationStatus = (db, values) =>
  db.query(getApplicationStatusStatement, values)

const updateProjectName = (db, values) =>
  db.query(updateProjectNameStatement, values)

const createCreditsAppReference = (db, values) =>
  retryDbOperation(createUniqueApplicationReference, [
    creditsAppPrefix,
    db,
    values
  ])

export {
  createApplicationReference,
  saveApplicationSession,
  deleteApplicationSession,
  getApplicationCountByContactIdAndOrganisationId,
  getApplicationSessionByReferenceContactIdAndApplicationType,
  getApplicationStatusesByContactIdAndOrganisationIdAndApplicationType,
  isPointInEngland,
  insertApplicationStatus,
  getApplicationStatus,
  applicationStatuses,
  updateProjectName,
  createCreditsAppReference
}
