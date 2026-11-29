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
- [x] Create .claude directory with basic rules and configs
- [x] Setup basic .gitignore
- [x] Setup basic project filestructure
- [x] Create AI Ussage documentation skill
- [x] Create master SPEC.md

### Basic App Setup
- [ ] Create app SPEC.md
    - [ ] App dependencies
    - [ ] Landing View
    - [ ] Login View (Fake)
    - [ ] User Settings View
    - [ ] Warehouse Explorer View
    - [ ] Service Health View (Dev)
    - [ ] Trino Confog Explorer View (Dev)
    - [ ] Warehouse Data Quality Indicators
    - [ ] Warehouse Transform Comparison View
    - [ ] Agent/Chat Window View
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
- [ ] Implmenet user login view (fake)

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

### Project Submission
- [ ] Cleanup Project Files
- [ ] Merge to Main 
- [ ] Make sure project is runable with one script
- [ ] Make sure project is buildable from scratch with one script (Ideally multi platform or conatinerized)
- [ ] Record video - Add it to homepage
- [ ] Update Main README.md
