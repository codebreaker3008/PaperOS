# Kiroween 2026 compliance

**Important:** the agent could not open the official Devpost pages (HTTP 403 to its fetch
tool). Rows marked "excerpt" are based on search-engine excerpts of the official pages;
rows marked "third-party" come from participant articles and **must be confirmed by you on
https://kiroween.devpost.com/rules before submitting**. Nothing is marked verified without
evidence in this repository.

Status key: ✅ satisfied with evidence · 🟡 prepared, needs your action · ❓ needs
confirmation against the official rules · ⬜ not done.

| # | Requirement | Source | Interpretation | Evidence | Status | Remaining action |
|---|---|---|---|---|---|---|
| 1 | Submission period Oct 30 2026 09:00 PT – Dec 4 2026 14:00 PT; no late entries | Official rules (excerpt) | Submit before Dec 4, 2:00 pm PT | — | 🟡 | Submit on Devpost before the deadline |
| 2 | Only new projects built during the submission period; projects started before Oct 30 (incl. Kiroween 2025) not eligible | Official site (excerpt) | All code written in this period | Git history: first commit 2026-12-02 11:57 +05:30; all code authored in this session (`docs/KIRO_DEVELOPMENT_LOG.md`) | ✅ | — |
| 3 | Working software application that uses Kiro | Official 2026 site (excerpt: specs, hooks, steering, powers, MCP, Kiro Crew) | Kiro used substantively during development | `.kiro/specs/*` (6 specs), `.kiro/steering/*` (6), `.kiro/hooks/*` (6), dev log | ✅ | — |
| 4 | Write-up explaining how Kiro was used | Third-party summary of 2025 rules | Devpost text section | `docs/DEVPOST_SUBMISSION.md` → "How we used Kiro" | 🟡❓ | Paste into Devpost; confirm field name |
| 5 | Category | Third-party (2026: Resurrection, Frankenstein, Skeleton Crew, Costume Contest) | Resurrection: revive obsolete tech | Punched-card programming revived (README, landing page) | 🟡❓ | Select "Resurrection" on Devpost |
| 6 | Public repository with an OSI-approved open-source license visible | Third-party (2025 rules summary) | MIT in repo root | `LICENSE` (MIT) | 🟡❓ | Make `github.com/codebreaker3008/PaperOS` public (it exists as `origin`; visibility not checked) |
| 7 | `/.kiro` directory at repo root and not in `.gitignore` | Third-party (2025 rules summary) | Commit `.kiro/` | `.kiro/` present; `.gitignore` explicitly does not ignore it; already in commit `e9434a7` | ✅ (local) | Push to the public repo |
| 8 | Demo video, under 3 minutes, showing the project working | Third-party (2025 summary); brief says < 3 min | Upload to YouTube/Vimeo, public | Script and storyboard: `docs/DEMO_SCRIPT.md` | ⬜ | Record and upload; add link to Devpost |
| 9 | Judges can access and test the app | Third-party (2025 summary) | Live URL or clear local instructions | Live: https://paperos-six.vercel.app/ (HTTP 200 on 2026-12-03, but serving the pre-fix build); `README.md` Quick start | 🟡 | Redeploy the latest commit on Vercel, then re-check |
| 10 | Submission in English | Brief | — | All docs in English | ✅ | — |
| 11 | Judging criteria (brief lists Potential Impact, Technological Implementation, Design, Innovation, Presentation; a third-party 2026 article says five criteria at 20% each) | Brief + third-party | Optimize all five | `docs/DEVPOST_SUBMISSION.md` maps features to criteria | ❓ | Confirm on official page |
| 12 | Third-party code/assets properly licensed | General rules | Only OSS dependencies with compatible licenses; original assets | `npm` deps (MIT/Apache/OFL fonts); sample data and images generated in-repo | ✅ | — |
| 13 | No employer or prior-hackathon IP | Brief | — | All code new; no external code copied | ✅ | — |
| 14 | No mandatory paid services, API keys or accounts for judges | Brief | Core works offline without keys | No backend; AI omitted; e2e runs without network services | ✅ | — |
| 15 | Judging period Dec 16 2026 – Jan 29 2027; winners ~Feb 3 2027 | Official rules (excerpt) | Keep the demo URL and repo available through judging | — | 🟡 | Don't take the deployment down |

## Discrepancies with the brief
- The brief asks for many separate spec documents; we wrote 6 consolidated specs that cover
  all 16 listed areas (language+registry+compiler; optical; runtime+debugger; sync+history+
  packages; forms+apps+data; frontend+accessibility+persistence+testing), to avoid shallow
  specs. Steering covers deployment/docs conventions.
- Paper Assistant (optional AI) is intentionally not built (see README "Known limitations").
