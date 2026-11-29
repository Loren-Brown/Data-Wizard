# Project Name
Data Wizard

## Summary
A no-code agentic web application for creating and managing data transforms.

## Features
- User Sign In
- User UI Seetings View
    - Dev Mode
    - Dark Mode
- User Warehouse Connetion Settings View
- Warehouse Explorer View
- Service Heath View (Dev Mode On)
- Basic warehouse data quality analysis tools
- Basic Agentic transform generator
    - Text Interface
    - SQL Functions
    - SQL Views
- Bring You Own Agent (BYOA) integration for transform generator
- Transform export

### Strech Goal
- Schema Documentation Viewer + Editor

### Future Additions
- Imporved warehouse integrations
- App and Service Observability
- Real Secure Sign In
- More complex transform features
    - Undo
    - Save/Load/Rollback
    - Schema version manager
    - In browser editor (Not abstracted by Agent)
- More complex data quality analysis
    - AI Powered
    - Agent interaction

## Tech Stack
Postgress 
    - Hosts example/dev warehouse
    - Hosts user DB
    - Hosts Trino DB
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
ES Lint
    - Linter to enforce basic code styling from agents


## Project Planning

### Project Setup
- [ ] Create .claude directory with basic rules and configs
- [ ] Setup basic .gitignore
- [ ] Setup basic project filestructure
- [ ] Create AI Ussage documentation skill
- [ ] Create master SPEC.md

### Basic App Setup
- [ ] Create basic React app (Bun, React Router, Ant Design)
- [ ] Implement landing page (with placeholder tabs and routing)
- [ ] Setup test suite
- [ ] Create local dev setup scripts
- [ ] Create local dev startup scripts

### Database Setup
- [ ] Create databse SPEC.md
- [ ] Setup Postgress
- [ ] Placeholder 'users' database
- [ ] Placeholder 'test-warehouse' database
- [ ] Placeholder 'trino' database
- [ ] 'test-warehouse' schema setup
- [ ] 'test-warehouse' CSV export scripts
- [ ] 'users' schema setup
- [ ] 'users' example data setup

### User Service
- [ ] Create user service SPEC.md
- [ ] Implement basic users service API
- [ ] Implmenet users service test suite
- [ ] Implmenet users service frontend integration + test suite
- [ ] Create 'Service Health' developer app view
- [ ] Implmenet user UI setings app view
- [ ] Implmenet user Warehouse setings app view

### Warehouse Service
- [ ] Create warehouse service SPEC.md
- [ ] Implement basic warehouse service API
- [ ] Implmenet warehouse service test suite
- [ ] Implmenet warehouse service frontend integration + test suite
- [ ] Update 'Service Health' developer app view
- [ ] Implmenet basic warehouse explorer app view

### Data Quality Service
- [ ] Create data-quality service SPEC.md
- [ ] Implement basic data-quality service API
- [ ] Implmenet data-quality service test suite
- [ ] Implmenet data-quality service frontend integration + test suite
- [ ] Update 'Service Health' developer app view
- [ ] Implmenet basic data quality checker in the warehouse explorer

### Data Transform Service (Trino)
- [ ] Create trino service SPEC.md
- [ ] Implement basic trino service API
- [ ] Implmenet trino service test suite
- [ ] Implmenet trino service frontend integration + test suite
- [ ] Update 'Service Health' developer app view
- [ ] Implmenet trino SQl function inspector view (Dev Only)
- [ ] Implmenet trino SQl view inspector view (Dev Only)
- [ ] Implmenet original vs transform app view (Likely toggle)
- [ ] Implmenet trino config export button and service

### Agent Service (BYOA)
- [ ] Create agent service SPEC.md
- [ ] Implmenet agent service test suite
- [ ] Implmenet agent service frontend integration + test suite
- [ ] Update 'Service Health' developer app view
- [ ] Add user config for Open AI key storrage
- [ ] Add floating agent interface (chat window)
- [ ] Update trino service with config validation and config CRUD for agent use
- [ ] Massage prompt engineering to get workable transform results

### MCP Support
- [ ] Update agent service SPEC.md
- [ ] Update test suite
- [ ] Implmenet MCP API
- [ ] Test local agent against MCP instead of BYOA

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

