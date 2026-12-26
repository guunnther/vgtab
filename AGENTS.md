# AI Assistant Instructions — VGTab

Before making changes to this repository, read [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) to understand the architecture, conventions, file map, and known quirks.

## Mandatory Documentation Rule
**After every code change, bug fix, or new feature:**
1. Update [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md):
   - Update the **Implemented Features & Exact Code Locations** table if files, symbols, or behaviors changed.
   - Update **Key API Endpoints** / **SQLite Schema** / **Known Quirks** if affected.
   - Update **Current Verification Status** with the latest test/typecheck results.
   - Append a concise dated bullet to the **Changelog** section.
2. Keep `packages/shared` pure TypeScript with zero DOM or Node-only dependencies.
3. Keep all site-specific HTML parsing isolated inside `apps/api/src/adapters/`.
4. Run `npm run typecheck && npm test` before reporting work complete.
