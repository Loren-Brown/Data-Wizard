# Transform Service

## Summary
Leverage agent service to generate a virtual warehouse view with transformed data and schemas to address data quality issues.  Store and export those transforms. 

## Features
- Leverage Agent service to generate transformed SQL views and schemas
    - Warehouse is read only
    - transforms can generate new tables, combine tables, and change schemas
    - Allow the user to see the change as a "draft" with an onscreen "approve" or "rollback" option.  Do not show the user the SQL. 
- Store transforms in the data-wizard database
- Update Warehouse Explorer to optionaly use transfromed schema and table views
- Export trasfroms in some kind of standardized format for an engineer to leverage


## Interface (API)
- Will review in plan

## Warehouse Service Changes
- Update warehouse service to conditionaly serve the vertual "transformed warehouse schema and data
- existing endpoints need an optional "virtual" argument
    - For schema and data samples
- Add a "reset" endpoint to clear all transforms defined on a warehouse

## Warehouse Explorer View Changes
- Add a toggle switch to show original or virtual warehouse explorer
    - Impacts explorer and data sample
- Add a "fix" button when you right click on a table or column if the data-quality service has suggested a fix.
    - The fix button will leverage the transform service
- When a fix is applied, allow the user to "approve" or "rollback" the change with buttons in the warehouse explorer tree.
- Add a reset button that clears all existing virtual views from a warehouse 
    - Leverage the new transform service endpoint
- Add a export button
    - leverages the transfrom service to trigger a download of the transform definition
        - Likely raw SQL for now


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
- Implmenet Warehouse Explorer app view changes
- 
