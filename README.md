# Data Wizard Project Summary
Authored by Loren Brown

## Why build Data Wizard?
**(Why you built what you built)**

### Idea
Data normalization and transform management is one of the most time consuming tasks when building an analytics system.  I have always wanted tooling to manage these transforms and better problem accessability for non-technical people.  I originally had the idea of a managment portal for manualy defined transfroms but I realized that would not be accessable.  I landed on an agentic transform generator tool where users could be fully abstracted from the SQL.  

The data quality evaluation feature was original an add-on feature from a seperate project idea but I realized it would be critical to the transfrom functionality.  I'm very happy with how the POC turned out.  The project is felxible and extendable.  It can easily be leveraged to design and implement a production ready system.  

### Core Conceps
- Agentic data quality evaluation
    - Plain english explinations
    - Easy to use and navigate
- Agentic virtual view generation
    - Viewable
    - Exportable
    - No-code
- Bring Your Own Agent (BYOA)
    - Alligns with Golden Analytics buisness modle
    - Gives customers controll of agent trust
- Extendable
    - Built with a microservice architecture
    - Well documented
    - Standard interfaces

### Impact

### Design


## How was AI leveraged?
**(How you used AI to build it)**

### Reaserch
I leverage agents heaviliy when designing a system.  Specifically, I find it's great for tool evaluation and basic architecture review.  It specifically helped me identify Bun and Trino as good fits for this project.  I ended up not using Trino but it could be leveraged in the future.

### Implementation
I leveraged an agent-heavy and highly perscriptive developmnet worflow to write and test code.  I wrote almost no code by instead focusing on agent tooling and spec writing.  I used skills and rules to plan my development cycles.  I focused heaviliy on tests suites and documentation to aid the agents and maintainers in understanding existing code and preventing regression issues.  In the end, I used $50 in claude tokens with Opus 5.5. 

### Challneges
The main development challenge I encountered was setting up a project workflow from scratch.  I previously used Cursor but I recently switched to VSCode and Claude.  Becasue of this, I was basically working from scratch.  I likely spend 1/3 of my time setting up the project for agentic development. 

A secondary challenge I always encounter with agentic developmenet is managing code organization and documentation.  My claude settings reflect this struggle.  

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
    - Implmentation steps with checkboxes
        - Includes documentation steps
- User resolves design issues flagged by Agent
- User Approves Plan
- Plan is implemented by agent
- Agent makes sure regression tests pass 
- User reviews code & app
    - Could add agentic code review step here
- Minor changes are implemented
- Code is commited

### Minor Change Workflow
- User requests change
- Agent updated tests
- Agent makes code change
- Agent validates regression tests
- Agent updates project documentation
- User inspects changes

## What would I add or change?
**(What you would do if you had more time)**

Overall, I am very happy the with state of my project.  Considering the time I spent, I think I ended up with highly functional proof of concept app that could potentially be leveraged at Golden Analytics and turned ino a real product.  Th remaining work is mostly a result of time and resource constrints for this take-home assesment.  

### Planned Features
- User Agent Interaction to better solve problmes
- Add deterministic data quality evaluation tools
    - Better performance
    - Cheaper (Less Agent Tokens)
- Expanded Data Quality Service
    - Add way more agentic checks
- Optional MCP interface to easily integrate external angents
- Real Security
- Real Warehouse Integrations

### Planned Changes
- Agentic Performance Improvements
    - Parrallelism
    - Better prompt engineering
- UX and UI Improvements
    - Rollback message could be nicer
    - View space management could be improved
    - I need to add a dedicated warehouse picker for better multi warehouse support
    - Accessability features need to be added
    - Better UX for existing transforms
Service Architecture Change
    - Make one data-wizard api that abstracts the backing services


# Data Wizard

A no-code agentic web application for creating and managing data transforms.



## TODO
- [ ] (Optional) Add more data quality checks
    - City column without a country column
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
