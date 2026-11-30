# Database Setup

## Summary
Setup scripts required to run 2 Postgress databses in a docker container. The first database will be used to manage user settings and trino confogs for the Data Wizard app.  The second database will be used to locally emulate a data warehouse.

## Container Setup
- one postgress container
- scripts to create and config the container for local dev use
- .env.example file to set ports, ips
- Scripts to setup 2 databases (Spec below)
- Explicitly no postgress security.  This is a dev tool.  The databses do not need usernames and passwords.  At minimum, the user should be "admin" and the password would be not set or "password"
- 1 setup.sh script should create the postgress container from scratch and run it. 

## Database 1
- Name "data-wizard"
- Tables
    - users (more to come later)
        - uuid
        - first_name
        - last_name
        - email
    - app_preferences
        - uuid
        - user_id
        - dark_mode (bool)
        - dev_mode (bool)
    - warehouse_connections
        - uuid
        - user_id
        - name
        - environment
        - address

## Databse 2
- Name "demo-warehouse"
- Tables will be generated from the example CSV datasest in `Assignment Notes/Example Datasets`
- Generate 3 postgress scehemas "olympic", "employee", and "movie"
- The generated messy_employee_dataset table go in the "employee" schema
- The generated olympic-athleats-and-results tables goes in the "olympic" schema
- The generated movies tables go in the "movies" schema

## Populate "data-wizard" data
- Create a defualt user names Loren Brown with the email loren.brown@data-wizard.demo
-  App preferences should be dark_mode "true" and dev_mode "false"