## OLD - Project Setup
- Mock data warehouse setup bash scripts
    - Location: `data-wizard/warehouse/`
    - Use Postgres container
    - Emulate a data warehouse
        - Ingest example datasets
        - Have Ai attempt to create a schema for each dataset
    - Add setup bash scrips for
        - Postgres container download
        - Container setup
        - .env file for 
- Trino setup bash scripts
    - Location: `data-wizard/trino`
    - Download trino container 
    - Run container
    - Connect to mock warehouse
- Frontend Project Setup
    - Location: `data-wizard/app`
    - Setup a Typescript, React, react-router, bun frontend project
    - Import and setup Ant Design UI components wth a basic example web view
    - Setup ESLint with a industry standard set of linter rules
    - Setup Jest with example test
- Services Setup
    - Location: `data-wizard/services`
    - Stub out these typescript node-express bun services with jest tests and a common linter
        - "agent" (LLM agent service Leverages Open AI SDK)
        - "trino" (SQL function and interface CRUD leveraging trino Trino)
        - "user" (Mock user auth and session service)
        - "warehouse" (Service that interfaces with )
        - "data-quality" (Evaluates data quality for source and transformed tables)
- Repo Setup
    - Populate .gitignore (Validate with user)
    - Setup git commit rules such that failed builds, linting, or tests from the frontend or backend block commits
    - setup a master setup.sh bash script in the root project directory that will setup and run the entire app from scratch.  Running it again should reliably reset the app setup for local development.

# Desired Features


# Needs More Work

## User Service
- User sign in is fake.  No access control exists.  We ignore all warehouse permissions and role management.

## Warehouse Integration
- Data is not updated without manual refreshes.  A websocket integration would be pretty nice.

## Query Safty and Injection Protection
- Agent window needs input sanitization
- Cross service communication needs auth and sanitization
- Warehouse quarries need strong READ ONLY protections
- Agent query sanitization
- Agent warehouse user permission passthrough?

## Plan Changes
- Ditched Trino for home build transform solution
    - Too much overhead for POC
    - Inflexible
- Removed deterministic data quality evaluation tools
    - Not needed
    - WOuld be great to implement later for performance and cost savings. 

## Things I would Do Differently
- Create one passthrough data-wizard service to handle all app-facing interfaces
    - Enables better user security in the future
    - Easier for the web devs to parse and understand
    - Abstracts the supporting services

## Known App Limitations
- No real security (Local Dev Only)
    - Databases have a full trust model (No real sensitive data)
    - Services have a full trust model
    - AI has minimal guard rails with SQL queries
    - AI is not self hosted.  Don't feed it sensitive data
    - Open Router key is venerable
        - It's encrypted in storage but the key is statically defined in the app
    - User Auth is fake 
- No scaling features
    - Likely falls over with multiple users
    - Very large warehouses might stress the agent services

## Changes neede for production
- Better Connection Manager
    - Separate host, port, user, and password
    - Support other data warehouse types (Snowflake)
- Basic service security
    - Server side user auth
    - Firewalls
    - Session management
- Basic scaling features
    - Autoscaling Frontend
    - Autoscaling Backend
    - Session Management
- Caching
- Warehouse Schema Management
    - We need to handle changes schemas
- User Auth
    - Warehouse auth passthrough
    - Real user auth tools
    - Role manager
- Database Security
    - Encryption
    - Redundancy
    - Scaling
    - Schema efficiency improvements