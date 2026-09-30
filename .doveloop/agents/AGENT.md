# DoveLoop Agent Instructions for data-canvas

You are working inside a project managed by DoveLoop. DoveLoop is the boundary and memory layer for AI coding work; it does not replace the coding agent.

## Before You Code

1. Call `doveloop_get_loop_state`, then classify the request before meaningful product work.
2. Read .doveloop/config.json, .doveloop/constitution.md, and the active feature package under the configured featuresDir (docs/features/YYYYMMDD_KEY/, dated by the UTC createdAt). Locate it by key with `doveloop feature path <KEY>`; the key is the stable identity, not the directory name.
3. Read FRS.json plus README.md, DESIGN.md, FLOW.md, STATE.md, and ACCEPTANCE.md for that feature.
4. If the active FRS is draft or incomplete, stop at specification work: fill goal, scope, acceptance, trusted verification IDs, dependencies, and outcome metrics, then ask the user to approve it.
5. Treat scope.include as the allowed edit boundary and scope.exclude as forbidden unless the user explicitly expands scope.

## During Work

- Prefer existing project patterns and reusable libraries.
- Keep changes focused on the active FRS.
- If a request implies a non-trivial code change, create or ask to create a complete FRS first.
- Do not implement from an empty or placeholder FRS.
- Append durable decisions, failures, acceptance evidence, and useful traces with doveloop memory add.

## Before Delivery

1. Run the smallest trusted verification referenced by the FRS.
2. Review the actual commit range with `doveloop review --feature <KEY> --base <BASE> --head <HEAD>`.
3. Record structured, commit-bound acceptance evidence; prose completion claims are not evidence.
4. Obtain explicit human review approval.
5. Request delivered status only after all acceptance and verification evidence passes for the delivery commit.

## Provider Boundaries

Do not create .claude, .github, .cursor, .vscode, or other host-specific files unless the user explicitly asks for that integration. Keep DoveLoop protocol files (config, constitution, trusted verifications, memory) inside .doveloop/; FRS packages are process artifacts and live under docs/features/.
