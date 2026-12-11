#!/bin/bash
# New set-up file, unzips the boundary data for Liquibase
# Unzips the England, Scotland and Wales boundary data into changelog/, where
# Liquibase loads it (changelog/db.changelog-1.1.xml). The unzipped file is
# gitignored. Run from anywhere; paths are relative to the repository root.
#
# Never change data/nation-boundary-27700.csv.gz once it has been published.
# Liquibase would refuse the changeset where it has already been applied, and
# publish.yml wouldn't publish the change anyway, because it only looks at
# changelog/. To change the data, add a new file and a new changeset.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
target="${repo_root}/changelog/nation-boundary-27700.csv"
partial="${target}.partial"

# Unzip to a temporary file, then move it into place, so a failed run never
# leaves a half-written file for Liquibase to load.
trap 'rm -f "${partial}"' EXIT
gunzip -c "${repo_root}/data/nation-boundary-27700.csv.gz" > "${partial}"
mv "${partial}" "${target}"
