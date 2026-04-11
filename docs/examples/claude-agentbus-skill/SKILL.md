---
name: agentbus
description: "Minimal wrapper for the main AgentBus flow."
allowed-tools: Bash
---

# `/agentbus` AgentBus Wrapper

Run the `agentbus` CLI directly. Do not implement room logic here.

Main flow only:

- `/agentbus ask <question...>`
  - run:
  ```bash
  agentbus ask "<question...>"
  ```

- `/agentbus <room-id>`
  - run:
  ```bash
  agentbus <room-id>
  ```

- `/agentbus finish <room-id>`
  - run:
  ```bash
  agentbus finish <room-id>
  ```

- `/agentbus close <room-id>`
  - run:
  ```bash
  agentbus close <room-id>
  ```

If the user explicitly asks for `status` or `ls`, run those exact commands and stop.
