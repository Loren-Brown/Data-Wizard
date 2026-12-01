# Data Wizard Project Summary
Creator: Loren Brown
Repo: [Github](https://github.com/Loren-Brown/Golden-Analytics-Take-Home/tree/main)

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
I built this app because data normalization and transform management is one of the most time consuming tasks when building an analytics system.  I have always wanted tooling to manage these transforms and better problem accessability for non-technical people.  I originally had the idea of a management portal for manually defined transforms but I realized that would not be accessible.  I landed on an agentic transform generator tool where users could be fully abstracted from the SQL.  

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
    - Aligns with Golden Analytics business model
    - Gives customers control of agent trust
- Extendable
    - Built with a microservice architecture
    - Well documented
    - Standard interfaces

## How was AI leveraged?
**(How you used AI to build it)**

### Research
I leverage agents heavily when designing a system.  Specifically, I find it's great for tool evaluation and basic architecture review.  It specifically helped me identify Bun and Trino as good fits for this project.  I ended up not using Trino but it could be leveraged in the future.

### Implementation
I leveraged an agent-heavy and highly prescriptive development workflow to write and test code.  I wrote almost no code by instead focusing on agent tooling and spec writing.  I used skills and rules to plan my development cycles.  I focused heavily on tests suites and documentation to aid the agents and maintainers in understanding existing code and preventing regression issues.  In the end, I used $50 in claude tokens with Opus 5.5. 

### Challenges
The main development challenge I encountered was setting up a project workflow from scratch.  I previously used Cursor but I recently switched to VSCode and Claude.  Because of this, I was basically working from scratch.  I likely spend 1/3 of my time setting up the project for agentic development. 

A secondary challenge I always encounter with agentic development is managing code organization and documentation.  My claude settings reflect this struggle.  

A third challenge I often encounter is dependency creep.  Agents often want to pull in dependencies that are not needed or well suited for the job. I made sure that all dependencies must be approved by me and documented.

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

Overall, I am very happy the with state of my project.  Considering the time I spent, I think I ended up with highly functional proof of concept app that could potentially be leveraged at Golden Analytics and turned ino a real product.  Th remaining work is mostly a result of time and resource constraints for this take-home assessment.  

### Planned Features
- User Agent Interaction to better solve problems
- Add deterministic data quality evaluation tools
    - Better performance
    - Cheaper (Less Agent Tokens)
- Expanded Data Quality Service
    - Add way more agentic checks
- Optional MCP interface to easily integrate external agents
- Real Security
- Real Warehouse Integrations

### Planned Changes
- Agentic Performance Improvements
    - Parallelism
    - Better prompt engineering
- UX and UI Improvements
    - Rollback message could be nicer
    - View space management could be improved
    - I need to add a dedicated warehouse picker for better multi warehouse support
    - Accessability features need to be added
    - Better UX for existing transforms
- Service Architecture Change
    - Make one data-wizard api that abstracts the backing services
- Improve transform service
    - Better storage pattern
    - More flexible

## Additional Documentation
### User Generated
- [Main Project Spec](SPEC.md)
- [Project Brainstorm Notes](<Assignment Notes/PROJECT_IDEAS.md>)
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

## TODO
- [ ] Package project so its easy to run
- [ ] Proof Read README.md
- [x] Code Cleanup
- [ ] Create new Open Router key for Demo
- [ ] Video Demo
- [ ] Add video demo to App Landing Page
- [ ] Finish Landing Page
    - Add repo link
    - Add readme contents
    - Add video
- [x] Spell check documents
- [x] make repo public