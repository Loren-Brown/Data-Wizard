# Data Wizard Project Summary
Creator: Loren Brown
Repo: [Github](https://github.com/Loren-Brown/Data-Wizard)

## What is Data Wizard?
Data Wizard is an agentic data warehouse data quality evaluation tool and transform generator.  It attempts to make data normalization for analytics systems "self service".  Its a non-technical no-code application that allows the user to evaluate data and schemas and automatically generate and inspect transforms.  The user can then export the transforms so an engineer can implement the fix.  The app features a "Bring Your Own Agent" model that leverages Open Router. 

Feature List [App Feature List](FEATURES.md)

## Video Demo
[![Data Wizard Demo](https://img.youtube.com/vi/knMszvXUoJg/0.jpg)](https://www.youtube.com/watch?v=knMszvXUoJg)


## Local Setup Instructions
### Get the app running
- Clone repo
- Install Docker [Docker](https://www.docker.com/products/docker-desktop/).
- Run `docker compose up --build` in the project root directory
- Open the app in browser [localhost:8080](http://localhost:8080) 
- Sign in with `loren.brown@data-wizard.demo`

### Enable Agentic Data Evaluation & Data Transform Generation
- Open user settings in the top right corner of the app
- Select **Open Router Key**
- Past in you Open Router API secret key (Provided to you directly, otherwise use your own)

### Shutdown
- `docker compose down`

### Data Reset
- `docker compose down -v`

### More Details
[docker/README.md](docker/README.md)

## Why build Data Wizard?
**(Why you built what you built)**

### Idea
Data normalization and transform management is one of the most expensive and time consuming components of an analytics system.  It typically requires constant maintenance and a deep understanding of the source and target datasets.  I built Data Wizard to empower any user to quickly identify and correct source data issues for use in analytics systems.  I originally had the idea of a management portal for manually defined transforms but I realized that would not be accessible or interesting.  I decided to take things further and develop an agentic data quality evaluation and transform generator tool where users could be fully abstracted from the technical challenges of transform management and effectively plan meaningful data cleanup and transform efforts.  

The data quality evaluation feature was original an add-on feature from a separate project idea but I realized it would be critical to the transform functionality.  I'm very happy with how the POC turned out.  The project is flexible and extendable.  It can easily be leveraged to design and implement a production ready system.  

### Core Concepts
- Agentic data quality evaluation
    - Plain english explanations
    - Easy to use and navigate
- Agentic virtual view generation
    - Viewable
    - Exportable
    - No-code
- Bring Your Own Agent (BYOA)
    - Convenient for a POC app
    - Gives customers control of agent trust
- Extendable
    - Built with a microservice architecture
    - Well documented
    - Standard interfaces

## How was AI leveraged?
**(How you used AI to build it)**

### Research
I leverage agents heavily when designing a system.  Specifically, I find it's great for tool evaluation and basic architecture review.  It specifically helped me identify Bun and Trino as good fits for this project.  I ended up not using Trino but it still could be leveraged in a future production adaptation of this app.

### Implementation
I leveraged an agent-first highly prescriptive spec-driven development workflow to build the app.  I wrote almost no code by instead focusing on agent tooling and spec writing.  I used skills and rules to plan my development cycles.  I focused heavily on tests suites and documentation to speed agent iterations and preventing regression issues.  In the end, I used roughly $50 in Opus 5.5 tokens to build a functioning POC.

### Agentic Services
I leverages agentic agents for two app features.  The data-quality service uses prompt engineering and an agent to evaluate a table column for data issues.  The transform service uses an agent to build a SQL transform that corrects the data issue.   

### Challenges

#### Project Workflow
The main development challenge I encountered was setting up a project workflow from scratch.  I previously used Cursor but I recently switched to VSCode and Claude.  Because of this, I was basically working from scratch.  I spent 1/3rd of my time setting up the project for agentic development. 

#### Documentation and code organization
Managing strict code organization and documentation for agentic code is always challenging.  I used extensive soft barriers such as claude rules and skills as my primary organization tool.  Ideally, deterministic tool such as linters and file structure analysis could be more extensively leveraged. 

#### Efficient Prompt Engineering
Due to the flexible nature of the data-quality and transform services, the agent service iterates slowly and inefficiently.  Leveraging structured responses and agent tools to significantly speed output. 

#### Dependency Creep  
Agents often want to pull in dependencies that are not needed or well suited for the job. I made sure that all dependencies must be approved by me and documented.

### Major Feature Workflow
- User creates a SPEC.md (Not agent editable)
- Agent generates a PLAN.md
    - Change Summary
    - Interface Definitions
    - Mermaid Diagrams
    - File structure plan
    - Test Plan with cases defined
    - Dependencies
    - Implementation steps with checkboxes
        - Includes documentation steps
- User resolves design issues flagged by Agent
- User Approves Plan
- Plan is implemented by agent
- Agent makes sure regression tests pass 
- User reviews code & app
    - Could add agentic code review step here
- Minor changes are implemented
- Code is committed

### Minor Change Workflow
- User requests change
- Agent updated tests
- Agent makes code change
- Agent validates regression tests
- Agent updates project documentation
- User inspects changes

## What would I add or change?
**(What you would do if you had more time)**

Overall, I am very happy the with state of my project.  Considering the time I spent, I think I ended up with highly functional proof of concept app that could potentially be leveraged by any analytics platform and turned into a real product.  The remaining work is mostly revolves around extending functionality and production system prep. 

The top additions or changes I would make are:
- Extending the data quality service to include more agentic checks and deterministic checks
- Improve agent performance with more efficient prompting and parallelism
- Refactor the transform service to better tolerate changes and updates

### Planned Features
- Add User Agent Interaction
    - User input for transforms
    - Custom data quality evaluation queries
    - Prompt injection protection
- Add deterministic data quality evaluation tools on top of the agentic tools
    - Better performance
    - Cheaper (Less Agent Tokens)
- Extend Agentic Data Quality Service
    - Add more agentic checks
    - Add suggestions for upstream data fixes
    - Improve data quality issue explanations
- Warehouse Schema and transform version management
- Agentic Performance Improvements
    - Enable Parallel Agent calls
    - Enable Agent Swarms
    - More efficient prompt engineering
- UX and UI Improvements
    - Rollback message could be nicer
    - View space management could be improved
    - I need to add a dedicated warehouse picker for better multi warehouse support
    - Accessability features need to be added
    - Better UX for existing transforms
- Agent Debug View
    - Show agent history in real time
    - log format

### Planned Architecture Changes
- Separate transform storage and transform generation service
    - Better separation of responsibilities
    - Better aligns with data quality service pattern 
- Service Architecture Change
    - Make one data-wizard api that abstracts the backing services
    - Standardizes client requests
    - Hides internal endpoints
    - Personal preference
- Improve transform service
    - Better storage pattern
    - More flexible updates
    - Needs to be extendable for schema versioning

### Production Prep
- Implement real user services
    - SSO Integration
    - Server side authentication (for all services)
    - User role management
- Implement scalable app DB
    - Update schemas
    - Setup distributed DB tooling
- Implement real warehouse integrations
    - Cloud provider plugins
    - Real warehouse config services
    - User Authentication
- Implement stronger SQL evaluation tools
    - Better injection protection
    - More limited syntax
    - Slow query protection
- Evaluate Agent Safety Model
    - The current model is a full trust
    - Should the model act on behalf of the user or a separate agent role?  
- Implement production management tools
    - Warehouse connection management
    - User management
    - Agent safety settings
- Expand agent integration options
    - Enable more agent source options
    - Enable customer to use their own agents
- Observability tooling
    - Add more meaningful logging
    - Add agent logs
    - Standardize log formats
    - Add traces & metrics

### Feature Ideas to Explore Further
- Data anonymization tools for better PII protection
    - Prevent Agents from ever seeing PII
    - Maybe prevent agents from ever seeing any real data
- Fully client side app model (No Trust)
    - This app can be updated to be served statically and run fully client side
    - Extremely cheap to operate
    - Client does not need to trust host with any sensitive data
    - Removes need for any network connections to client services

### Known Bugs
- Unable to "fix" multiple columns
    - Fixing one column squashes existing fix
    - Also breaks rollback logic
- Unable to evaluate and fix from the virtual view.
    - Ex: If I split a column into a new table, and want to take action on another column. 
- Table is not re-evaluated for data quality after transform is applied
- Tables and columns are not obviously actionable
- The Open Router key is encrypted in the DB but the encryption key is statically defined in the code
- "Quality Rating" typically only shows yellow status.  The expected color should be relative to the impact.
- Agentic service status not visible after refresh  
- Rollback feature behaves like a stack (New change must be rolled back before old change)

## Additional Documentation
### User Generated
- [Main Project Spec](SPEC.md)
- Component Specs
    - [App SPEC](data-wizard/app/SPEC.md)
    - [Databases SPEC](scripts/dev/databases/SPEC.md)
    - [Users Service SPEC](data-wizard/services/users/SPEC.md)
    - [Warehouse Service SPEC](data-wizard/services/warehouse/SPEC.md)
    - [Agent Service SPEC](data-wizard/services/agent/SPEC.md)
    - [Data Quality Service SPEC](data-wizard/services/dataQuality/SPEC.md)
    - [Transform Service SPEC](data-wizard/services/transform/SPEC.md)

### AI Generated
- [App Feature List](FEATURES.md)
- [Project Dependencies List](DEPENDENCIES.md)
- [User Prompt History](<AI Usage/prompts/HISTORY.md>)
- Agent Generated Plans (based off user specs)
    - [Local DB](<AI Usage/plans/2026-11-29_1554_local-postgres-databases.md>)
    - [User Service](<AI Usage/plans/2026-11-29_1701_users-service.md>)
    - [Warehouse Service](<AI Usage/plans/2026-11-29_1858_warehouse-service.md>)
    - [Unused Data Table Pagination](<AI Usage/plans/2026-11-29_2028_sample-pagination.md>)
    - [Agent Service](<AI Usage/plans/2026-11-29_2147_agent-service.md>)
    - [Data Quality Service](<AI Usage/plans/2026-11-29_2331_data-quality-service.md>)
    - [Data Quality Service Speed Improvement](<AI Usage/plans/2026-11-30_1110_data-quality-speed-up.md>)
    - [Data Quality Service Directory Refactor](<AI Usage/plans/2026-11-30_1230_data-quality-prompt-folder.md>)
    - [Service Directory Refactor](<AI Usage/plans/2026-11-30_1253_users-warehouse-file-layout.md>)
    - [Transform Service](<AI Usage/plans/2026-11-30_1410_transform-service.md>)