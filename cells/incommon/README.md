# InCommon, In C.

Private Parc prototype based on Christopher de Beer's 4 April 2017 badge and T-shirt note, the later Ensign selective disclosure idea and the December 2026 discussion of longitudinal panels. The six founding questions, symbols and sampling exercise are prototype choices.

Open the cell as a signed-in member. Set 001 has six optional questions. A position identifies a question and a motif identifies an exact choice. Hidden and skipped answers look alike. The SVG contains no participant ID, hidden answers or timestamps. A visible answer is decodable. The operator can access stored data. Use fictional or non-sensitive information.

Members can create personal or shared sets. A shared set is immediately available to all granted callers. No invites are sent. Personal sets are filtered by their creator on the server. The question order and options are fixed. Researcher and organisation labels are self-declared. No money, research contracts, open enrolment or real phone sampling are involved.

Each signed-in Parc identity has separate dated visits per set. The latest answer controls inclusion in current counts. Prior visits remain available to the participant until erased. Aggregate suppression below five contributors per question is a display rule. Repeated observations, small groups and differencing can disclose answers. This is unsuitable for sensitive research. Erasure removes live visits, with no guarantee about backups or previously exported data.

Sampling draws 60 distinct fictional records uniformly from 1,000. The latest draw persists for the owner. Simulated answers never enter real results. Pilot participation is by Parc access, with no claim of population representativeness.

## Maintenance

Edit index.ts (authenticated server), core.mjs (validation, counts and sampling), browser.js and style.css. Run node build.mjs and node test.mjs before deploying the resulting page.ts with source changes. The private cell table uses sets, answers#<set id> and simulation partitions. Conditional writes prevent stale updates. For a larger pilot replace per-set reads of all visit histories with a separate consent-filtered aggregate projection and paginated individual histories. Establish independent privacy review, withdrawal, retention, sampling and payment arrangements before external recruitment.
