# Project Name
Data Wizard

# Idea Summary
A no-code agentic web application for creating and managing data transforms.

# MVP Features
- Warehouse explorer
- Data anotation editor
- Bring You Own Agent (BYOA) integration
- Basic data quality analysis
- Basic Agentic transform generator
    - Text Interface
    - SQL Functions
    - SQL Views
- Transform export

# Streach Goal Features
- 3rd party dataset API integration

# Future Features
- Real warehouse integrations
- Real user accounts and management
- More complex transform features
- More complex data quality analysis

# Tech Stack
Postgress 
    - Emulates Data Warehouse
Trino
    - Manages SQL functions and views
    - Memory connector for easy local cached setup
Node + Express
    - Backend
    - Typescript
    - Industry standard for simple APIs and services
    - Maybe experiment with NestJS
React
    - Frontend
    - Tyepscript
React-router
    - Standard routing framework
Bun
    - Package manager
    - Test runner
Ant Design
    - Styled UI Toolkit
Open Router
    - LLM hosting
Open AI SDK
    - BYOA toolkit 
~~Jest~~ (Redundant with bun)
    - Frontened and backend Testing Framework
ES Lint
    - Linter to enforce basic code styling from agents


# Developer Plan 

## Project Setup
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


## Warehouse Browser (TODO)

## Schema Browser (TODO)

## Data Quality Service

## Transform Service (Trino Setup)

## Agent Service (BYOA + Prompt Engineering)
