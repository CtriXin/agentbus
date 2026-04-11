# Claude `/agentbus` Adapter MVP

This adapter exposes AgentBus through a thin Claude skill wrapper.
The skill delegates to the `agentbus` CLI. It does not reimplement room logic.

## Prerequisites

1. Build and link the CLI:

```bash
cd /Users/xin/auto-skills/CtriXin-repo/agentbus
npm install
npm run build
npm link
```

2. Confirm the shared data root is available:

```bash
agentbus list
```

Default shared root:

```text
/Users/xin/.agentbus
```

## Supported Commands

- `/agentbus ask <question...>`
- `/agentbus <room-id>`
- `/agentbus finish <room-id>`
- `/agentbus close <room-id>`
- `/agentbus status <room-id>`

## Smart Shorthand

The wrapper can also use AgentBus smart mode:

- `/agentbus ask <question...>`: create a room and record the original question
- `/agentbus <room-id>`: join this room from the current session
- `/agentbus finish <room-id>`: read the current result
- `/agentbus close <room-id>`: close the room

## Skill File

Claude in this environment uses `SKILL.md`, not `mail.json`.

Create:

```text
~/.claude/skills/agentbus/SKILL.md
```

You can copy the example file from:

```text
/Users/xin/auto-skills/CtriXin-repo/agentbus/docs/examples/claude-agentbus-skill/SKILL.md
```

## Example Wrapper Behavior

The wrapper should map:

```text
/agentbus ask What is 2+2?
```

to:

```bash
agentbus ask "What is 2+2?"
```

and:

```text
/agentbus room-abc123
```

to:

```bash
agentbus room-abc123
```

Main examples:

```text
/agentbus ask What is 2+2?
/agentbus room-abc123
/agentbus finish room-abc123
/agentbus close room-abc123
```

## Dual-Terminal Workflow

Terminal A:

```bash
agentbus ask "What is the best caching strategy?"
agentbus finish room-abc123
agentbus close room-abc123
```

Terminal B:

```bash
agentbus room-abc123
```

## Notes

- `agentbus` currently preserves room history after `close`.
- `agentbus <room-id>` joins the current session and may trigger pending dispatch, but it is not a promise that a real host-native agent loop is already wired.
- Internal commands such as `watch`, `pending`, `reply`, `kill`, and `clean` are advanced/debug paths, not the main user flow.
- Identity files live under `/Users/xin/.agentbus/identities/`.
- PID files live under `/Users/xin/.agentbus/pids/`.
