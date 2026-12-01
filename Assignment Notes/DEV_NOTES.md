## OLD - Project Setup
- Mock data warehouse setup bash scripts
    - Location: `data-wizard/warehouse/`
    - Use Postgress container
    - Emulate a data warehouse
        - Ingest example datasets
        - Have Ai attempt to create a schema for each dataset
    - Add setup bash scrips for
        - Postgress container download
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
    - Setup git commit rules such that faild builds, linting, or tests from the frontend or backend block commits
    - setup a master setup.sh bash script in the root project directory that will setup and run the enire app from scratch.  Runing it again should reliably reset the app setup for local developmenet.

# Desired Features


# Needs More Work

## User Service
- User sign in is fake.  No access controll exists.  We ignore all warehouse permissions and role management.

## Warehouse Integration
- Data is not updated without manual refreshes.  A websocket integration would be pretty nice.

## Query Safty and Injection Protection
- Agent window needs input sanitization
- Cross service comunication needs auth and sanitization
- Warehouse qualires need strong READ ONLY protections
- Agent query sanitization
- Agent warehouse user permission passthrough?

## Plan Changes
- Ditched Trino for home build transform solution
    - Too much overhead for POC
    - Inflexible
- Removed deterministic datat quality evaluation tools
    - Not needed
    - WOuld be great to implmenet later for perfroamnce and cost savings. 

## Things I would Do Differently
- Create one passthrough data-wizard service to handle all app-facing interfaces
    - Enables better user seurity in the future
    - Easier for the web devs to parse and understand
    - Abstracts the supporting services

## Known App Limitations
- No real security (Local Dev Only)
    - Databases have a full trust model (No real sensitive data)
    - Services have a full trust model
    - AI has minimal guard rails with SQL queries
    - AI is not self hosted.  Dont feed it sensitive data
    - Open Router key is vlnerable
        - It's encrpted in storrage but the key is statically defined in the app
    - User Auth is fake 
- No scaling features
    - Likley falls over with multiple users
    - Very large warehouses might stress the agent services

## Changes neede for production
- Better Connection Manager
    - Seperate host, port, user, and password
    - Support other data warehouse types (Snowflake)
- Basic service security
    - Server side user auth
    - Firewalls
    - Session management
- Basic scaling features
    - Autoscaling Frontend
    - Autoscaling Backend
    - Session Manegment
- Cacheing
- Warehouse Schema Management
    - We need to handle changings chemas
- User Auth
    - Warehouse auth passthrough
    - Real user auth tools
    - Role manager
- Database Security
    - Encryption
    - Redundancy
    - Scaling
    - Schema eficiency improvements