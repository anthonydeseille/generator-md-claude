# generator-md-claude

Interactive `CLAUDE.md` generator for **Spring Boot / Angular / Kubernetes** projects.

## Usage

```bash
npx github:anthonydeseille/generator-md-claude
```

To pin a version: `npx github:anthonydeseille/generator-md-claude#<tag-or-commit>`.

Run it at the root of your project. Options:

| Option | Effect |
|---|---|
| `-y`, `--skip-prompts` | regenerate from `.md-claude.json` without questions |
| `-f`, `--force` | overwrite existing files without asking |
| `--dry-run` | print the result without writing anything |

The latest Spring Boot, Java and Angular versions are fetched from Spring Initializr and the npm registry when the questionnaire starts (static fallback lists when offline).

During the questionnaire, press `Shift+Tab` to go back to the previous question (your answer is preselected) and `Ctrl+C` to quit.

## Supported layouts

| Layout | What the generator adds |
|---|---|
| Monorepo | one CLAUDE.md per directory; "API change and frontend update in the same PR" rule |
| Backend-only repository | link to the frontend repository; any API contract change is breaking: backward compatibility or versioning |
| Frontend-only repository | link to the backend repository; client generated from a remote OpenAPI spec; no invented endpoints |
| Infrastructure-only repository | images built elsewhere, immutable tags, migrations run by a Job |

In every case you can say where deployment lives: in the repository, in a separate infrastructure repository, or nowhere yet. Operations rules (kube contexts, HA, ShedLock…) are added even when the infrastructure lives elsewhere.

## Generated files

- `CLAUDE.md`: overview, commands, git conventions, Kubernetes safety rules (always loaded by Claude).
- `backend/CLAUDE.md`, `frontend/CLAUDE.md`, `deploy/CLAUDE.md`: detailed rules, loaded only when Claude works in that directory (merged into the root file when the directory is `.`).
- `.claude/settings.json`: permissions (read access outside production, writes require approval, `delete` and production denied). Claude is also denied reading credential files, depending on your stack: `~/.m2/settings.xml`, `~/.gradle/gradle.properties`, `~/.npmrc` and project `.npmrc`, `~/.yarnrc.yml`, `~/.kube/config`, `~/.docker/config.json`. Builds still read them normally. Merged with any existing file; nothing is removed.
- `.claude/commands/bootstrap.md`: the `/bootstrap [backend|frontend|deploy]` command, to run once in Claude Code. It scaffolds the skeleton with Spring Initializr and the Angular CLI, then adds what Initializr does not provide (springdoc, MapStruct, ArchUnit, Spotless, Jib, ShedLock…). Versions come from Initializr and Maven Central, never from Claude’s memory. It overwrites nothing and deploys nothing. At the end of the questionnaire, if the project is not scaffolded yet, the generator offers to open Claude Code with `/bootstrap` directly.
- `.devcontainer/` (optional): an isolated dev container for Claude Code, see below.
- `.md-claude.json`: your answers, to commit. Running the tool again offers them as defaults.

In every `CLAUDE.md`, everything below the `<!-- md-claude:manual … -->` line is kept when regenerating.

## Dev container (optional)

Adapted from [Anthropic's reference dev container](https://github.com/anthropics/claude-code/tree/main/.devcontainer). Claude runs as a non-root user, without your host credentials (`~/.m2`, `~/.npmrc`, `~/.kube`… are not mounted), behind a default-deny firewall. In this setting, `claude --dangerously-skip-permissions` becomes a reasonable option.

| File | Content |
|---|---|
| `devcontainer.json` | VS Code / IntelliJ / `devcontainer` CLI entry point; starts the firewall on every start |
| `compose.yaml` | the `dev` container (workspace, Maven/Gradle cache, Claude config volume), plus the optional Docker sidecar |
| `Dockerfile` | Node, JDK (Eclipse Temurin, your Java version), Claude Code, kubectl/oc + helm when relevant |
| `init-firewall.sh` | outbound allowlist: Anthropic, GitHub, npm, Maven Central / Gradle, Spring Initializr, Playwright/Cypress downloads, your extra domains, the API servers of the mounted kubeconfig |

Questionnaire choices:

- **Docker** (only asked with Testcontainers or docker compose): *none*, the strongest isolation (integration tests run outside the container, and the generated CLAUDE.md tells Claude so), or a *Docker-in-Docker sidecar*. The sidecar is privileged and its network is not filtered: anything Claude runs through Docker can reach the internet. Published ports are reachable at host `docker`, not `localhost`.
- **Extra domains**: internal Maven/npm registries, as hosts, URLs or IPv4 CIDRs.
- **Environment variables**: names of host variables passed in (registry tokens). Claude can read them: prefer read-only tokens.
- **Kubeconfig**: a non-production kubeconfig mounted read-only. Leave empty for no cluster access.

Claude is denied editing `.devcontainer/` (it could otherwise widen its own allowlist on the next rebuild). To change these files, run the generator again: files identical to the previous generation are replaced silently, hand-edited ones trigger a prompt.

Limitations: domains are resolved once at start (CDN IPs can change: restart the container), IPv6 is blocked entirely, and the firewall needs the `NET_ADMIN` capability.

## Known limitation

Claude Code permission rules are prefix matches. Blocking production therefore relies on the `kubectl --context <ctx> -n <ns> <verb>` order enforced in CLAUDE.md. The real safeguard remains a kubeconfig/RBAC with no production access for Claude’s session.

Likewise, `Read(...)` deny rules only block Claude’s file tools: a Bash command such as `cat ~/.npmrc` is not covered unless Claude Code’s sandbox is enabled (`/sandbox`). Keep secrets out of these files where possible: `${env.NEXUS_PASSWORD}` in `settings.xml`, `${NPM_TOKEN}` in `.npmrc`.
