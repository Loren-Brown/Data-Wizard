# Agent Service

## Summary
A "Bring Your Own Agent" style agent service that we can leverage to generate SQL function, SQL views, and analyze warehouse data/schemas.  The Open AI service will use the users configured secret key.  

## Tools
- Bun API
- Typescript (Strongly Typed)
- Open AI Agents SDK
- MCP
- bun.sql
- Open Router (Open AI Compliant)

## MCP Tools
- getTableSchema (retuns specific table schema)
- getData (Raw Read Only SQL query against a specific warehouse)

## Patterns
- Web Sockets to manage chat sessions

## Agent Persona
Name: Gandolf
Nob: Analyze data readyness for ingestion into an analytics platform
Personality:  A snarky but helpfull wizard from middle earth

## Interface
POST   /agent/session                      {warehouseConnectionId} → {sessionId}
    - Request header contains Open AI Secret Key
POST   /agent/session/{sessionId}/messages {message} → SSE stream of events
GET    /agent/session/{sessionId}/messages → stored history (to redraw the chat)
DELETE /agent/session/{sessionId}
GET    /agent/health

## Workflow
- Create Plan (Service Only)
- Document API (openapi: 3.1.0)
- Write test
- Implment service
- Test service
