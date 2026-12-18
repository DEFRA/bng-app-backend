<!--
CDP Migration
New file in bng-app-backend: says where the test workbook comes from
-->

# Test metric workbook

`metric-4.1.xlsx` is a copy of a Biodiversity Metric workbook, for the
`/api/processtrustedfile` tests.

It's a copy of `metric-4.1.xlsm`, the 4.1 test workbook in the metric package's
test data, published with
[`@defra/bng-metric-service`](https://www.npmjs.com/package/@defra/bng-metric-service).
The ProcessTrustedFile tests in
[bng-service-migration](https://github.com/DEFRA/bng-service-migration) use the
same workbook.

It's Natural England's Biodiversity Metric calculation tool, filled in with
test data. Changed from the original:

- The macros are removed, so it's saved as `.xlsx`. The metric package reads
  only the cells, and extracts the same data from this copy as from the
  original.
- Personal data is removed: names in the file properties, user names and
  folders in saved file paths, the applicant's name on the start page (now
  "Joe Test"), and saved map locations.

Contains public sector information licensed under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
