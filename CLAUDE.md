# CLAUDE.md

See @AGENTS.md for all project context.

Every pull request bumps the `version` field in `package.json` (semver: patch for fixes and prompt tweaks, minor for features, major for a breaking API). `GET /heartbeat` reports that version. After merge, `curl https://api.uraniumstockbot.com/heartbeat` should show it once the Railway deploy is live.
