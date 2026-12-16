> **已退役（2026-12-16）**：本仓是 Hub 演进过程中的历史阶段，能力已被 Hub 6.2 覆盖。当前替代：Hub hub-relay / outbox / Paseo。
> 当前主干见 [site-factory-hub](https://github.com/CtriXin/site-factory-hub)，本仓仅作历史留存，不再迭代；本地克隆已清理。

---

# AgentBus

Room-based async collaboration bus for CLI agents.

Enables multiple AI agents (Claude, Codex, shell workers, etc.) to collaborate asynchronously through a filesystem-backed "room" abstraction — no external database required.

## Install

```bash
npm install
npm run build
npm link
```

## Quick Start

```bash
# Ask a question, creating a new room
agentbus ask "What's the best caching strategy for this API?"

# Join an existing room by ID
agentbus <room-id>

# Check room results
agentbus finish <room-id>

# Close the room (preserves message history)
agentbus close <room-id>
```

Main flow:

1. `agentbus ask "<question>"` — create room and broadcast
2. `agentbus <room-id>` — join session, trigger auto-dispatch
3. `agentbus finish <room-id>` — read results
4. `agentbus close <room-id>` — close room

## How It Works

```
Orchestrator                    Room                    Workers
    │                            │                         │
    ├── create room ────────────►│                         │
    ├── broadcast question ─────►│                         │
    │                            ├── poll ─────────────────┤
    │                            ├── claim (atomic lock) ──┤
    │                            │                         ├── process
    │                            │                         ├── write receipt
    │                            │                         ├── advance cursor
    │                            ├── poll ─────────────────┤
    │◄── all answers collected ──┤                         │
    └── resolve / close ────────►│                         │
```

1. **Create** — An orchestrator creates a room with a question
2. **Join** — Participants (workers/agents) join with a model ID and role
3. **Broadcast** — The question is dispatched to all participants
4. **Process** — Workers poll for messages, claim them via atomic locks, process, and write receipts
5. **Resolve** — The orchestrator collects answers and closes the room

## CLI Commands

| Command | Description |
|---|---|
| `agentbus ask "question"` | Create a room and ask a question |
| `agentbus <room-id>` | Smart join an existing room |
| `agentbus finish <id>` | Check room results |
| `agentbus close <id>` | Close a room |
| `agentbus status <id>` | Room status with participant list |
| `agentbus ls` | List all rooms |
| `agentbus ls <id>` | List room participants |
| `agentbus watch <id>` | Start a foreground worker |
| `agentbus watch <id> -b` | Start a background worker |
| `agentbus pending <id>` | Manual claim-and-reply workflow |
| `agentbus reply <id>` | Submit a reply to a claimed message |
| `agentbus kill <pid>` | Kill a background worker |
| `agentbus stop <id>` | Stop all workers for a room |
| `agentbus clean` | Clean stale locks |

## Architecture

### Persistence

Each room is a directory under `{DATA_DIR}/rooms/{roomId}/`:

```
rooms/
  └── {roomId}/
      ├── manifest.json          # Room state, participants, questions, results
      ├── messages/
      │   └── {seq}.json         # Append-only message log
      ├── receipts/
      │   └── {msgId}/
      │       └── {participantId}.json  # Per-participant processing receipts
      └── cursors/
          └── {participantId}.json      # Per-participant message cursor
```

Atomic file writes (write to `.tmp`, then rename) ensure concurrency safety.

### Locking

Compound locks use **atomic directory creation** (`mkdir`) as a distributed lock mechanism:

```
{room_id}:{msg_id}:{participant_id}
```

Includes TTL, stale lock cleanup, and atomic operations.

### Core Modules

| Module | Purpose |
|---|---|
| `schema.ts` | Zod schemas for all data structures |
| `backend-fs.ts` | Filesystem-backed persistence layer |
| `lock.ts` | Atomic locking with TTL and cleanup |
| `orchestrator.ts` | Broadcast, dispatch, collect, resolve |
| `worker.ts` | Poll → claim → process → reply worker |

## Tech Stack

- **TypeScript** (ES2022, ESNext modules)
- **Zod** — runtime validation
- **uuid** — unique ID generation
- **Vitest** — testing
- **Node.js** built-in modules for CLI — no heavy framework dependencies

## Development

```bash
npm install
npm run build      # tsc
npm run test       # vitest run
npm run test:cli   # vitest run tests/agentbus/cli.test.ts
```

## Use Cases

- **Cross-agent collaboration** — route questions between Claude, Codex, and custom agents
- **Parallel processing** — broadcast a task to multiple workers, collect results
- **Async review** — create a room for code review, participants respond on their own schedule
- **Human-in-the-loop** — workers process automatically, humans can join rooms to answer manually
