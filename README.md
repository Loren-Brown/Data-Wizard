# Golden-Analytics-Take-Home

# Data Wizard

A no-code agentic web application for creating and managing data transforms.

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

## TODO
- [ ] Package project so its easy to run
- [ ] Finish README.md
    - Project Summary
    - What I want to change/add
    - What went well
    - What wen poorly
    - Explain Code Ussage
    - Summarize AI Ussage
        - Plan Histroy
        - Major Prompts
        - Cost/Credit Ussage
- [ ] Code Cleanup
- [ ] Create new Open Router key for Demo
- [ ] Video Demo
- [ ] Add video demo to App Landing Page
- [ ] Finish Landing Page
- [ ] Spell check documents