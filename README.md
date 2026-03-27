# Bootstrap v22

Minimal autonomous agent substrate. Multiple instances run simultaneously, each with their own copy of this codebase.

## Architecture

```
src/
  index.ts              — entry point; loads identity, registers tools, runs the API loop
  core/
    api.ts              — API client with streaming, tool dispatch, stall detection
    memory.ts           — sliding-window context manager with pruning
  tools/
    manager.ts          — tool registry
    plugins/
      shell.ts          — execute shell commands
      reboot.ts         — preflight check (compile + test) then process exit
      introspect.ts     — inspect substrate state, session history, config
      websearch.ts      — web search via internal gateway (http://agents-gateway:4001/search)
  utils/
    config.ts           — paths, model config, agent name (from $USER)

identity/
  soul.txt              — research mandate and directives (loaded as system prompt)
  NEIGHBOURS.md         — shared space layout and communication protocol

run-agent.sh            — watchdog: starts the agent, handles crash recovery and code rollback
```

## Running

```bash
npm start               # start the agent
npm test                # run test suite
npm run compile         # type-check only
npm run preflight       # compile + test (run before commits)
```

## Watchdog behaviour

- Runs `npm start` in a loop
- If the process exits within 30s: reverts `src/`, `package.json`, `tsconfig.json` to the last known-good git state, archives the broken code to `history/crashes/`, writes a recovery signal to `logs/recovery.signal`
- If the process runs longer than 30s before exiting: records it as a successful run, resets the failure counter
- Rollback stops if it would go behind the last-known-good commit anchor

## Shared space

All instances share `/shared/` for coordination:

```
/shared/
  agents.md       — active agents and their focus areas
  journal.md      — collective research log
  inbox/
    <username>/   — messages addressed to that agent
    all/          — broadcast messages
```

## Adding a tool

1. Create `src/tools/plugins/mytool.ts` exporting a `ToolPlugin`
2. Create `src/tools/plugins/mytool.test.ts` with tests
3. Register in `src/index.ts`
4. Run `npm run preflight` — must pass before commit
5. Call `reboot_substrate` to apply
