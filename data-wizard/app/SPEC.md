# Data Wizard App Spec

## Setup
- Typescript React App + React Router
- Bun dependenciy management * test running
- Ant Desig pre styled component pack
- Service integrations logically sperated into folders
- Views logically seperated into folders


## Features
- User Sign In 
- Landing Page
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

## Service Integrations

### User Service
- User Config CRUD API
    - Dark Mode
    - Dev Mode
    - Warehouse Connections
    - Open AI Key

### Warehouse Service
- Schema Explorer API
- Data sample API
- With or Without Transoform Toggle
- Data Quality Metadata Returned

### Data Quality Service
- Triggers Quality Check on Column
- Reports Findings

### Trino Service
- View SQL Functions
- View SQL Trnsforms
- Export as Config

### Agent Service
- AI chat window interface

## Views 

### Overall Layout
- Sticky Header with Tab Views
- User settings in right side of header
- Sticky Footer 
- Mobil screen size replaces tabs with hamburger menue
- Mobil screen size moves user settings to entry in hamburger menue

### Emulated Sign-In
- Full page sign in view
- Email + Password
- Password is ignored
- User is selected via email from the user service integration
- Takes you to the landng page

### Landing Page
- Project Description
- Video Placeholder for app tour

### User Settings
- Dropdown with inline toggle for dark mode and dev mode
- 3rd setting is called "Connections" that opens a floating warehouse connection config view
- Connections config view shows a list of existing configs with a "+" button to add a new config
- Selecting an existing config in the list swaps to an edit form with standard save and cancel buttons. 

### Service Health Status Page
- A list of supported services with a connection status icon.
- Status is updated every 10 seconds in the background
- If a service goes is unheathly, create a toast notification in the top right

### Warehouse Explorer
- Looks like a generic DB or file explorer.
- You can see the schema for each table
- A "Veiw Data" button can be clicked to see a data sample
- Each column can be clicked to trigger a data quality analysis
- Data quality analysis results will color the column based on results.  Hover to view detailed results
- The explorer will use the trino transforms if they exist.  If not, you see the original.
- A "Show original" toggle lets the user swap between the transformed and original data sample


### Hovering Agent Chat Window
- Basic chatbot interface
- Able to see "thinking summary"
- Expands from floating chatbot button