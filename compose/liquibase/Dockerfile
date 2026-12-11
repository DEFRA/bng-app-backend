# New set-up file, the Liquibase image for local runs
# Liquibase 5 has no Postgres driver built in, so add it to the image, as
# check-schema.yml does before running Liquibase
FROM liquibase:5.0.1
RUN lpm add postgresql --global
