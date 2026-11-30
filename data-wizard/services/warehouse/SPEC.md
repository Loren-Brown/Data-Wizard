# Warehouse Service

## Summary
The Warehouse service will enable the data wizard app to fully isnpect data warehouses with connections configured through the users service.  It should list available warehouses, describe warehouses schemas and tables, and return sample data for each warehouse.  It will be expanded to suppot different data sources but for now, it will only support postgress databases.  It will be expanded in the future to return schemas, tables, and data transfromed via Trino but that change will come later.

## Tools
- Bun API
- Typescript (Strongly Typed)
- Bun.sql is postgress driver

## Interface (API)
- warehouse/{userId} get
    - returns JSON list of warehouse connection IDs, names, and environments 
- warehouse/description/{warehouseConnectionId} get
    - Returns JSON database description
- warehouse/data/ get
    - JSON request payload
        - schema
        - table
        - sample-limit

## Data Source
- postgress via bun.sql
- Uses user warehouse connections to populate available warehouse list

## Workflow
- Create Plan (Service + App Integration)
- Document API (openapi: 3.1.0)
- Write test
- Implment service
- Test service
- Setup data-wizard react app service stub
- Write react service integration tests
- Implmenet data-wizard react app service integration
- Run tests
- Implmenet Warehouse Explorer app view
