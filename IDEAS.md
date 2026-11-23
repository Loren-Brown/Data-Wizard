# Project Ideas / Brainstorm

## Focus Areas
- Solution not specific to a dataset
- Data "Value" for non technical but smart and motivated users
- Web application
- Interactive
- Show dev guided agent and not the other way around

## Favorite Ideas
- Interactive Data Transform Wizzard
    - Basically a no-code UI for Trino experimentation
    - Trino on top of warehouse
    - Highlight missing data
    - Identify unique and non-unique columns 
    - Highlight non standard data
        - Emails
        - Names
        - Phone
    - Problmes to solve
        - UI
        - User based trino definitions (Memory connector?)
        - Can an agent generate basic SQl transform functions?
        - 

- Interactive data normalizer
    - Upload a CSV
    - Automaticaly detects issues
    - Guilde the user through decision making
    - Agent generates cleanup/transform rules
    - Outputs an action plan + transform logic
    - # How do I detect likely schema issues?
    - # What does the action plan look like?
    - # Who is the audience for the action plan?
- Interactive data quality evaluator
    - Data warehouse integration
    - Detects missing data percentage
    - Detects unique vs non-unique columns
    - Detects inieficient column types
    - Suggests Common Column Fixes
        - Phone (Country, number)
        - Email (common-regex)
        - Universal Address
        - Universal Name
        - 

## Ideas
- MCP
- Bring your own agent (BYOA)
- "Explain this" agent
- 3D visualizations
- Interactive visulaizations
    - History Playback with namimation
    - Data "Zoom" features
    - Wiki lookup agent
- ~~Statistical Filters~~
    - Too advanced for typical user
- ~~Data normalization tools~~
    - Challenge was for a customer facing experience
- User facing data quality score
- User facing permission/incomplete dataset warnings
- Realtime Dataset Integration
    - Might bee too time consuming (maybe fake it?)
    - Insight/Trend alerts
    - Insight or View email subscription feature
    - 

## Stack
- SQLite
- Graphana
- 

## Architecture rules
- Call out security shortcuts for POC work
- Mobile compatability
- Bias towards off the shelf solutions
    - Custom components or libs are expensive to maintatin
- Open source only
- Assume user access/role control exists on the warehouse
    - We will fake this for time
- Code organization is critical 
    - Dont let the agents make a mess
- All interfaces should have design documents
- Validation and regression test suites are critical to success
- UX is important but this is a POC, not a final product
    - Manage your time
