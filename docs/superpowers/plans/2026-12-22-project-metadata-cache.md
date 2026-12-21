# Project Metadata Cache Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show only GitHub-provided project descriptions and topics, with successful repository metadata responses cached for one month.

**Architecture:** Keep the existing server-side per-repository GitHub REST requests and opt each request into Next.js persistent caching with a 2,592,000-second revalidation interval. Make description and tags optional in the `Project` type, preserve the repository-name title on fetch failure, and render description/tags only when returned by GitHub.

**Tech Stack:** Next.js 16 Cache Components, server `fetch`, TypeScript, React.

**Spec:** `docs/superpowers/specs/2026-12-22-project-metadata-cache-design.md`

## Global Constraints

- Cache successful responses for one month (2,592,000 seconds) through Next.js persistent fetch caching on Vercel.
- Render only metadata returned by GitHub. Do not add local descriptions or topics, including for `blocky`; omit absent fields and keep the existing repository-name title behavior.
- Keep the current project list, project links, live links, and card styling otherwise unchanged.

## Review Focus

- HTTP 200 with a description and topics: both fields are mapped from the repository response and rendered.
- HTTP 200 with a null description and empty or missing topics: those fields remain absent and no empty description paragraph or tags row is rendered.
- Non-200 response or network exception: retain the repository-name title, but do not synthesize description or topics.
- Missing or malformed `topics` in the response: do not render tags from invalid data.
- Request caching: GitHub metadata fetch opts into the exact 2,592,000-second revalidation lifetime.

---

### Task 1: Cache and render only available GitHub metadata

**Files:**
- Modify: `utils/getProjects.ts` — optional metadata fields, cache configuration, and GitHub response normalization.
- Modify: `components/projectItem.tsx` — conditionally render available description and topics.
- Test: `C:\Users\swapn\AppData\Local\Temp\opencode\projectMetadataCacheRegression.cjs` — temporary Node regression harness, outside the repository because it has no test runner or test script.

**Interfaces:**
- Consumes: Existing `getProjects(): Promise<Project[]>` and `fetchFromGitHub(link, liveUrl)` data flow.
- Produces: `Project` with required `title`, `link`, and `featured`, optional `description?: string` and `tags?: string[]`, and unchanged optional `liveUrl`.

- [ ] **Step 1: Write the failing regression harness**

  Load the actual `utils/getProjects.ts` and `components/projectItem.tsx` via TypeScript transpilation, stub project configuration and `fetch`, and assert the five Review Focus cases. The request stub records its options; render the actual card through React server rendering to assert available text appears and missing fields do not create empty UI.

- [ ] **Step 2: Run it and verify the expected failures**

  Run: `node C:\Users\swapn\AppData\Local\Temp\opencode\projectMetadataCacheRegression.cjs`

  Expected: fail because the GitHub request has no one-month `next.revalidate` option and empty metadata is currently represented/rendered instead of omitted.

- [ ] **Step 3: Implement the minimal changes**

  In `utils/getProjects.ts`, set `next: { revalidate: 2592000 }` on the repository API `fetch`; map a non-empty GitHub description to the optional `description` field; map `topics` only when it is a non-empty array containing only strings; and leave both metadata fields absent in static normalization/failure paths while preserving the current title, link, live URL, and featured behavior. In `components/projectItem.tsx`, render the description paragraph only when the description is non-empty; keep tags conditional on a non-empty array.

- [ ] **Step 4: Run the regression harness and TypeScript check**

  Run: `node C:\Users\swapn\AppData\Local\Temp\opencode\projectMetadataCacheRegression.cjs`

  Expected: PASS for mapping, missing/failed metadata omission, and the 30-day cache option.

  Run: `npx tsc --noEmit`

  Expected: exit code 0.

- [ ] **Step 5: Check whitespace and commit the scoped changes**

```powershell
git diff --check
git add -- docs/superpowers/specs/2026-12-22-project-metadata-cache-design.md docs/superpowers/plans/2026-12-22-project-metadata-cache.md utils/getProjects.ts components/projectItem.tsx
git commit -m "feat: cache GitHub project metadata"
```

- [ ] **Step 6: Push the existing PR branch and verify the PR head**

Run: `git push origin fix/contribution-calendar-no-scroll`

Expected: the existing open PR #250 updates to the new commit; verify its head branch is `fix/contribution-calendar-no-scroll`.
