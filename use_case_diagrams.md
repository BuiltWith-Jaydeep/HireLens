# HireLens 👁️🔍 - System Use Case Diagrams

> **Course:** MCA Semester - III (Subject Code: MC03094171)  
> **Subject:** Research Work(Phase-1) / Minor Project  
> **Section:** 3.1 System Design - Use Case Diagrams  
> **Source of truth:** the draw.io UML set in `Resources/UML/use case/` (`hirelens-overall-usecase.drawio`, `hirelens-guest-usecase.drawio`, `hirelens-candidate-usecase.drawio`, `hirelens-recruiter-usecase.drawio`, `hirelens-admin-usecase.drawio`). The Mermaid diagrams below mirror those files.  
> **Compatible with:** [Draw.io](https://app.diagrams.net/) (`Arrange` > `Insert` > `Advanced` > `Mermaid`)  
> **Last updated:** 2026-09-27

The diagrams show the **designed** system. The implementation (frontend phase, mock data) deliberately differs in a few places — each use case's **Status** in the tables says what is built, and the full list is in [Deviations from UML](#-deviations-from-uml) at the end.

---

## 📋 How to Use in Draw.io

1. Open **[draw.io](https://app.diagrams.net/)**.
2. Go to top menu: **Arrange** -> **Insert** -> **Advanced** -> **Mermaid**.
3. Clear the default text box and **paste the Mermaid code block** for the diagram you want.
4. Click **Insert** to generate your diagram!

**Notation used:** solid line = association (actor ↔ use case) · `«include»` = the base always runs the included use case (arrow base → included) · `«extend» [condition]` = optional/conditional behaviour (arrow extension → base). There are **no external actors**; notifications are in-app.

**Status legend:** ✅ Built (frontend, mock data) · 🟡 Partly built / UI only · 🔁 Built differently (see deviation #) · ⏳ Planned, not built yet

---

## 1. 🌐 Overall System Use Case Diagram

Actors: **Guest**, and the abstract **Registered User** with its children **Candidate**, **Recruiter** and **Admin** (generalisation).

```mermaid
flowchart LR
    G["👤 Guest"]
    RU["👥 Registered User\n(abstract)"]
    C["👤 Candidate"]
    R["💼 Recruiter"]
    A["🛡️ Admin"]
    C -->|generalises| RU
    R -->|generalises| RU
    A -->|generalises| RU

    subgraph HireLens ["HireLens Recruitment Platform (Overall System)"]
        subgraph Shared ["Shared"]
            S1(["Browse Jobs"])
            S2(["View Job Details"])
            S3(["Login"])
            S4(["Logout"])
            S5(["Forgot Password"])
            S6(["Reset Password"])
            S7(["Change Password"])
            S8(["View Notifications"])
            S9(["Close Job"])
            S10(["Auto-Reject Open Applications"])
        end
        subgraph GuestP ["Guest"]
            G1(["View Landing Page"])
            G2(["Register as Candidate"])
            G3(["Verify Email"])
        end
        subgraph CandP ["Candidate"]
            C1(["Apply for Job"])
            C2(["Attach Resume"])
            C3(["View Candidate Dashboard"])
            C4(["View My Applications"])
            C5(["View Application Details"])
            C6(["Withdraw Application"])
            C7(["View Interview Schedule"])
            C8(["View Saved Jobs"])
            C9(["View Candidate Profile"])
            C10(["Delete Candidate Account"])
        end
        subgraph Hub ["Notification Hub"]
            N1(["Send In-App Notification"])
        end
        subgraph RecP ["Recruiter"]
            R1(["Create Job"])
            R2(["View My Jobs"])
            R3(["View Applicant Board"])
            R4(["Move Application Stage"])
            R5(["View Candidate Details"])
            R6(["Submit Evaluation"])
            R7(["Schedule Interview"])
            R8(["View Analytics"])
            R9(["View Recruiter Profile"])
            R10(["Delete Recruiter Account"])
            R11(["Notify Admin of Hire"])
        end
        subgraph AdmP ["Admin"]
            A1(["View Admin Dashboard"])
            A2(["View Org Analytics"])
            A3(["View All Jobs"])
            A4(["View Applicant Pipeline"])
            A5(["View Users"])
            A6(["Create Recruiter"])
            A7(["Set Temporary Password"])
            A8(["Edit Recruiter"])
            A9(["Enable / Disable User"])
            A10(["Delete Recruiter"])
            A11(["Reassign Recruiter Jobs"])
        end
    end

    G --- G1 & G2 & S3 & S1 & S2
    RU --- S3 & S4 & S7 & S8
    C --- C1 & C3 & C4 & C5 & C10 & C8 & C9 & S1 & S2
    R --- R1 & R2 & R5 & R8 & R9 & R10 & R3 & S9 & S1 & S2
    A --- S9 & A1 & A2 & A3 & A4 & A6 & A5

    S5 -.->|"«extend»"| S3
    S5 -.->|"«include»"| S6
    S3 -.->|"«extend» [user not logged in]"| C1
    G2 -.->|"«include»"| G3
    C1 -.->|"«include»"| C2
    C7 -.->|"«extend» [if scheduled]"| C5
    C6 -.->|"«extend» [stage up to Offer]"| C5
    C10 -.->|"«include»"| C6
    C1 -.->|"«include»"| N1
    C6 -.->|"«include»"| N1
    R6 -.->|"«extend»"| R5
    R7 -.->|"«extend»"| R5
    R7 -.->|"«include»"| N1
    R4 -.->|"«extend»"| R3
    R4 -.->|"«include»"| N1
    R11 -.->|"«extend» [stage = Hired]"| R4
    R11 -.->|"«include»"| N1
    S9 -.->|"«include»"| S10
    S9 -.->|"«include»"| N1
    A8 -.->|"«extend» [recruiter]"| A5
    A9 -.->|"«extend»"| A5
    A10 -.->|"«extend» [recruiter]"| A5
    A11 -.->|"«extend» [has open jobs]"| A10
    A6 -.->|"«include»"| A7
```

**Notes on the diagram (from the UML):** Withdraw is allowed up to the Offer stage and the recruiter is notified · when a candidate is hired all admins are notified · closing rejects Applied/Screening/Interview applications with a message (Offers stay pending) · the UML also has an automatic close when all vacancies are filled — **not built**, see deviation #2.

---

## 2. 🚪 Guest Module Use Case Diagram

```mermaid
flowchart LR
    G["👤 Guest"]

    subgraph GuestModule ["HireLens Recruitment Platform (Guest Module)"]
        subgraph Public ["Public Access"]
            G1(["View Landing Page"])
            G2(["Browse Jobs"])
            G3(["Search Jobs"])
            G4(["Filter Jobs"])
            G5(["Suggest Alternative Keyword"])
            G6(["View Job Details"])
        end
        subgraph Reg ["Registration"]
            G7(["Register as Candidate"])
            G8(["Validate Password Strength"])
            G9(["Verify Email"])
            G10(["Resend Verification Email"])
            G11(["Upload Avatar"])
            G12(["Upload Resume"])
            G13(["Add Skills"])
        end
        subgraph Auth ["Authentication"]
            G14(["Login"])
            G15(["Forgot Password"])
            G16(["Reset Password"])
        end
    end

    G --- G1 & G2 & G6 & G7 & G14
    G3 -.->|"«extend»"| G2
    G4 -.->|"«extend»"| G2
    G5 -.->|"«extend»"| G3
    G7 -.->|"«include»"| G8
    G7 -.->|"«include»"| G9
    G10 -.->|"«extend» [email not received]"| G9
    G11 -.->|"«extend»"| G7
    G12 -.->|"«extend»"| G7
    G13 -.->|"«extend»"| G7
    G15 -.->|"«extend»"| G14
    G15 -.->|"«include»"| G16
```

**Notes:** Apply is candidate-only — a guest who clicks Apply is sent to Login and returned to the job afterwards · Login is blocked until the email address has been verified (**not built yet**).

---

## 3. 👤 Candidate Module Use Case Diagram

```mermaid
flowchart LR
    C["👤 Candidate"]

    subgraph CandidateModule ["HireLens Recruitment Platform (Candidate Module)"]
        subgraph Auth ["Authentication"]
            C1(["Login"])
            C2(["Logout"])
            C3(["Forgot Password"])
            C4(["Reset Password"])
        end
        subgraph Disc ["Job Discovery"]
            C5(["Browse Jobs"])
            C6(["Search Jobs"])
            C7(["Suggest Alternative Keyword"])
            C8(["Filter Jobs"])
            C9(["View Job Details"])
            C10(["Save Job"])
            C11(["View Saved Jobs"])
            C12(["Remove Saved Job"])
        end
        subgraph Apps ["Applications"]
            C13(["Apply for Job"])
            C14(["Attach Resume"])
            C15(["Upload New Resume"])
            C16(["Add Cover Note"])
            C17(["Send Application Notifications"])
            C18(["View Dashboard"])
            C19(["View My Applications"])
            C20(["Filter Applications"])
            C21(["View Application Details"])
            C22(["View Stage Timeline"])
            C23(["Withdraw Application"])
            C24(["Send Withdrawal Notification"])
        end
        subgraph Prof ["Profile"]
            C25(["View Profile"])
            C26(["Edit Profile"])
            C27(["Manage Skills"])
            C28(["Update Resume"])
            C29(["View Resume"])
            C30(["Download Resume"])
            C31(["Upload Avatar"])
        end
        subgraph Acc ["Account & Security"]
            C32(["Change Password"])
            C33(["Delete Account"])
            C34(["Confirm Current Password"])
        end
        subgraph Notif ["Notifications"]
            C35(["View Notifications"])
            C36(["Filter by Kind"])
            C37(["Open Notification"])
            C38(["Mark as Read"])
            C39(["Mark All as Read"])
        end
    end

    C --- C1 & C2 & C5 & C9 & C11 & C13 & C18 & C19 & C21 & C25 & C32 & C33 & C35
    C3 -.->|"«extend»"| C1
    C3 -.->|"«include»"| C4
    C6 -.->|"«extend»"| C5
    C8 -.->|"«extend»"| C5
    C7 -.->|"«extend»"| C6
    C10 -.->|"«extend»"| C9
    C12 -.->|"«extend»"| C11
    C1 -.->|"«extend» [user not logged in]"| C13
    C13 -.->|"«include»"| C14
    C13 -.->|"«include»"| C17
    C15 -.->|"«extend»"| C14
    C16 -.->|"«extend»"| C13
    C20 -.->|"«extend»"| C19
    C21 -.->|"«include»"| C22
    C23 -.->|"«extend» [stage up to Offer]"| C21
    C23 -.->|"«include»"| C24
    C26 -.->|"«extend»"| C25
    C27 -.->|"«extend»"| C25
    C28 -.->|"«extend»"| C25
    C29 -.->|"«extend»"| C25
    C30 -.->|"«extend»"| C29
    C31 -.->|"«extend»"| C26
    C32 -.->|"«include»"| C34
    C33 -.->|"«include»"| C34
    C33 -.->|"«include»"| C23
    C36 -.->|"«extend»"| C35
    C37 -.->|"«extend»"| C35
    C38 -.->|"«extend»"| C35
    C39 -.->|"«extend»"| C35
```

**Note:** candidates never see recruiter scores or private notes (in the built system this also covers the AI match score; they do see their own general resume score — deviation #7).

---

## 4. 💼 Recruiter Module Use Case Diagram

```mermaid
flowchart LR
    R["💼 Recruiter"]

    subgraph RecruiterModule ["HireLens Recruitment Platform (Recruiter Module)"]
        subgraph Jobs ["Job Management"]
            R1(["Create Job"])
            R2(["Save as Draft"])
            R3(["Publish Job"])
            R4(["View My Jobs"])
            R5(["Edit Job"])
            R6(["Unpublish Job"])
            R7(["Close Job"])
            R8(["Reopen Job"])
            R9(["Delete Job"])
            R10(["Auto-Reject Open Applications"])
            R11(["Notify Affected Candidates"])
            R12(["Auto-Close Job"])
        end
        subgraph Pipe ["Applicant Pipeline"]
            R13(["View Applicant Board"])
            R14(["Search Applicants"])
            R15(["Filter Applicants"])
            R16(["Export Applicants"])
            R17(["Move Application Stage"])
            R18(["Send Stage Notification"])
            R19(["Notify Admin of Hire"])
        end
        subgraph Eval ["Candidate Evaluation"]
            R20(["View Candidate Details"])
            R21(["View Prior Evaluations"])
            R22(["Submit Evaluation"])
            R23(["View Resume"])
            R24(["Download Resume"])
            R25(["Schedule Interview"])
            R26(["Send Interview Notification"])
            R27(["Email Candidate"])
        end
        subgraph Auth ["Authentication / Profile / Account"]
            R28(["Login"])
            R29(["Logout"])
            R30(["Forgot Password"])
            R31(["Reset Password"])
            R32(["View Profile"])
            R33(["Edit Profile"])
            R34(["Edit Company Profile"])
            R35(["Change Password"])
            R36(["Delete Own Account"])
            R37(["Confirm Current Password"])
        end
        subgraph Board ["Job Board"]
            R38(["Browse Jobs"])
            R39(["Search Jobs"])
            R40(["Filter Jobs"])
            R41(["View Job Details"])
        end
        subgraph AN ["Analytics & Notifications"]
            R42(["View Analytics"])
            R43(["View Notifications"])
            R44(["Filter by Kind"])
            R45(["Open Notification"])
            R46(["Mark as Read"])
            R47(["Mark All as Read"])
        end
    end

    R --- R1 & R4 & R13 & R20 & R28 & R29 & R32 & R35 & R36 & R38 & R41 & R42 & R43
    R2 -.->|"«extend»"| R1
    R3 -.->|"«extend»"| R1
    R3 -.->|"«extend» [draft]"| R4
    R5 -.->|"«extend»"| R4
    R6 -.->|"«extend» [published]"| R4
    R7 -.->|"«extend» [published]"| R4
    R8 -.->|"«extend» [closed]"| R4
    R9 -.->|"«extend» [no applicants]"| R4
    R7 -.->|"«include»"| R10
    R7 -.->|"«include»"| R11
    R12 -.->|"«include»"| R7
    R12 -.->|"«extend» [all vacancies filled]"| R17
    R14 -.->|"«extend»"| R13
    R15 -.->|"«extend»"| R13
    R16 -.->|"«extend»"| R13
    R17 -.->|"«extend»"| R13
    R17 -.->|"«include»"| R18
    R19 -.->|"«extend» [stage = Hired]"| R17
    R20 -.->|"«include»"| R21
    R22 -.->|"«extend»"| R20
    R23 -.->|"«extend»"| R20
    R24 -.->|"«extend»"| R20
    R25 -.->|"«extend»"| R20
    R25 -.->|"«include»"| R26
    R27 -.->|"«extend»"| R20
    R30 -.->|"«extend»"| R28
    R30 -.->|"«include»"| R31
    R33 -.->|"«extend»"| R32
    R34 -.->|"«extend»"| R32
    R35 -.->|"«include»"| R37
    R36 -.->|"«include»"| R37
    R39 -.->|"«extend»"| R38
    R40 -.->|"«extend»"| R38
    R44 -.->|"«extend»"| R43
    R45 -.->|"«extend»"| R43
    R46 -.->|"«extend»"| R43
    R47 -.->|"«extend»"| R43
```

**Notes (UML):** closing rejects Applied, Screening and Interview applications with a message; Offers stay pending · one step forward or back, or Reject from any stage; Hired, Rejected and Withdrawn cards are final; hiring is blocked once all vacancies are filled · deleting the account is blocked while any of the recruiter's jobs are published. **Built differently:** per-job stages, no Auto-Close Job, no hiring block at capacity, closing is a request finalized by an admin (deviations #1–#5).

---

## 5. 🛡️ Admin Module Use Case Diagram

```mermaid
flowchart LR
    A["🛡️ Admin"]

    subgraph AdminModule ["HireLens Recruitment Platform (Admin Module)"]
        subgraph Users ["User Management"]
            A1(["View Users"])
            A2(["Search Users"])
            A3(["Filter Users"])
            A4(["Disable User"])
            A5(["Enable User"])
            A6(["Create Recruiter"])
            A7(["Edit Recruiter"])
            A8(["Reset Recruiter Password"])
            A9(["Set Temporary Password"])
            A10(["Delete Recruiter"])
            A11(["Reassign Recruiter Jobs"])
        end
        subgraph Jobs ["Job Oversight"]
            A12(["View All Jobs"])
            A13(["Close Job"])
            A14(["Auto-Reject Open Applications"])
            A15(["Notify Affected Candidates"])
            A16(["Notify Recruiter of Closure"])
            A17(["View Applicant Pipeline"])
            A18(["View Evaluations"])
        end
        subgraph Auth ["Authentication & Account"]
            A19(["Login"])
            A20(["Logout"])
            A21(["Forgot Password"])
            A22(["Reset Password"])
            A23(["Change Password"])
            A24(["Confirm Current Password"])
        end
        subgraph Dash ["Dashboard & Analytics"]
            A25(["View Dashboard"])
            A26(["View Org Analytics"])
        end
        subgraph Notif ["Notifications"]
            A27(["View Notifications"])
            A28(["Filter by Kind"])
            A29(["Open Notification"])
            A30(["Mark as Read"])
            A31(["Mark All as Read"])
        end
    end

    A --- A1 & A6 & A12 & A17 & A19 & A20 & A23 & A25 & A26 & A27
    A2 -.->|"«extend»"| A1
    A3 -.->|"«extend»"| A1
    A4 -.->|"«extend» [active]"| A1
    A5 -.->|"«extend» [disabled]"| A1
    A7 -.->|"«extend» [recruiter]"| A1
    A10 -.->|"«extend» [recruiter]"| A1
    A8 -.->|"«extend»"| A7
    A6 -.->|"«include»"| A9
    A8 -.->|"«include»"| A9
    A11 -.->|"«extend» [has open jobs]"| A10
    A13 -.->|"«extend» [status = published]"| A12
    A13 -.->|"«include»"| A14
    A13 -.->|"«include»"| A15
    A13 -.->|"«include»"| A16
    A18 -.->|"«extend»"| A17
    A21 -.->|"«extend»"| A19
    A21 -.->|"«include»"| A22
    A23 -.->|"«include»"| A24
    A28 -.->|"«extend»"| A27
    A29 -.->|"«extend»"| A27
    A30 -.->|"«extend»"| A27
    A31 -.->|"«extend»"| A27
```

**Notes (UML):** a disabled recruiter cannot log in; their published jobs stay live · deleting a recruiter is blocked while they have open jobs, unless they are reassigned first · read-only: the admin cannot move applications or edit jobs · admins are notified whenever a candidate is hired. **Built differently:** the admin also *finalizes* recruiter close requests, and must choose whom to keep when a job is over capacity (deviation #3).

---

## 🏢 Multi-company additions (2026-09-30 — not in the `.drawio` set)

The build adds two actors and several use cases on top of the diagrams above (deviations #8, #9, #14–#16). Full rules: [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md).

```mermaid
flowchart LR
    CEO([Company admin / CEO])
    SA([Super-admin — HireLens])
    R([Recruiter])
    subgraph HireLens
        U1(["Register Company"])
        U2(["Verify Email (6-digit code)"])
        U3(["Review Company Registration"])
        U4(["Request to Join Company"])
        U5(["Review Recruiter Request"])
        U6(["Request Company Details Change"])
        U7(["Review Company Details Change"])
        U8(["Disable / Enable Company"])
        U9(["Manage Industries & Global Templates"])
        U10(["View Audit Log"])
        U11(["Unlock Hidden Gate"])
    end
    CEO --- U1
    U1 -. include .-> U2
    SA --- U3
    R --- U4
    U4 -. include .-> U2
    CEO --- U5
    CEO --- U6
    SA --- U7
    SA --- U8
    SA --- U9
    CEO --- U10
    SA --- U10
    SA --- U11
```

| ID | Use case | Actor | Status |
|---|---|---|---|
| C-1 | Register Company (3 cards) → email code → wait for review | Company admin | ✅ mock |
| C-2 | Review Recruiter Request (approve / reject with reason, warnings shown) | Company admin | ✅ mock |
| C-3 | Edit Company Profile / Request Company Details Change | Company admin | ✅ mock |
| C-4 | View Company Audit Log | Company admin | ✅ mock |
| R-12 | Request to Join Company (matched by website → name → LinkedIn) → email code | Recruiter | ✅ mock |
| R-13 | First login of an invited recruiter (code + own password) | Recruiter | ✅ mock |
| S-1 | Unlock Hidden Gate (draw a circle around the logo + passphrase) | Super-admin | ✅ mock |
| S-2 | Review Company Registration / Details Change | Super-admin | ✅ mock |
| S-3 | Disable / Enable Company | Super-admin | ✅ mock |
| S-4 | Manage Industries & Global Pipeline Templates | Super-admin | ✅ mock |
| S-5 | View Platform Overview & Audit Log | Super-admin | ✅ mock |
| G-8 | Verify Email with a 6-digit code (every signup) | Guest | ✅ mock (was ⏳) |

## 📑 Use Case Descriptions Table (For Report Section 3.1)

### Guest

| ID | Use Case | Description | Pre-conditions | Status |
| :--- | :--- | :--- | :--- | :--- |
| G-1 | View Landing Page | Marketing page with the intro video, hero canvas, features and team | — | ✅ |
| G-2 | Browse Jobs | Public list of published jobs | — | ✅ |
| G-3 | Search / Filter Jobs | Keyword search; filter by location and type | On the job list | ✅ |
| G-4 | Suggest Alternative Keyword | "Did you mean …?" when a search finds nothing | Search returned no results | ✅ |
| G-5 | View Job Details | Full job description; Apply sends a guest to Login and back | — | ✅ |
| G-6 | Register as Candidate | 3-step wizard; includes Validate Password Strength and Verify Email; optional avatar, resume, skills | Not logged in | ✅ wizard · ⏳ email verification · ✅ AI resume score preview (deviation #7) |
| G-7 | Resend Verification Email | Re-send the verification link | Email not received | ⏳ |
| G-8 | Login | Email + password for every role | Account exists and is not disabled | ✅ on the server since B5 (bcrypt, httpOnly session cookie); no demo logins (deviation #9) |
| G-9 | Forgot / Reset Password | Request a reset link; set a new password | Account exists | 🟡 request screen only (no email sent) · ⏳ reset |

### Candidate

| ID | Use Case | Description | Pre-conditions | Status |
| :--- | :--- | :--- | :--- | :--- |
| C-1 | Apply for Job | Apply with a resume (attached from the profile or newly uploaded) and an optional cover note; candidate and recruiter are notified | Logged in; job published; not applied before | ✅ (+ one-time AI match score, hidden from the candidate) |
| C-2 | View Dashboard | Summary of the candidate's applications | Logged in | ✅ |
| C-3 | View My Applications / Filter Applications | All applications with stage badges; filter | Logged in | ✅ filter by progress + sort · ⏳ filter by job/date |
| C-4 | View Application Details / Stage Timeline | The job's stages and the dated history of this application | Has the application | ✅ (the job's own stages — deviation #1) |
| C-5 | Withdraw Application | Withdraw with confirmation; the recruiter is notified; record kept as Withdrawn | Application in an open stage | ✅ allowed from any open stage |
| C-6 | View Interview Schedule | Upcoming interview for an application | Interview scheduled | ⏳ |
| C-7 | Save Job / View Saved Jobs / Remove Saved Job | Bookmark jobs | Logged in | ⏳ |
| C-8 | View / Edit Profile, Manage Skills | Headline, location, phone, links, skills | Logged in | ✅ |
| C-9 | Update / View Resume | Replace the resume with upload progress | Logged in | ✅ (+ AI general score on every upload — deviation #7) · 🟡 download |
| C-10 | Upload Avatar | Profile picture | Logged in | 🟡 at signup only |
| C-11 | Change Password / Delete Account | Both confirm the current password; delete withdraws active applications | Logged in | ⏳ |
| C-12 | View Notifications | List, open, mark one / all as read | Logged in | ✅ · ⏳ filter by kind |

### Recruiter

| ID | Use Case | Description | Pre-conditions | Status |
| :--- | :--- | :--- | :--- | :--- |
| R-1 | Create Job (Save as Draft / Publish) | New job with details and vacancies | Logged in | ✅ + pipeline template/custom stages (deviation #1) |
| R-2 | View My Jobs / Edit Job | Own jobs only; edit details | Logged in | ✅ pipeline editable any time; occupied stages need a destination |
| R-3 | Unpublish / Reopen / Delete Job | Job lifecycle actions | See conditions in the diagram | 🔁 not built (deviation #4) |
| R-4 | Close Job | Auto-reject open applications and notify candidates | Job published | 🔁 recruiter *requests*; an admin finalizes (deviation #3) |
| R-5 | Auto-Close Job | Close automatically when all vacancies are filled | All vacancies filled | 🔁 not built — a "capacity reached" notification instead (deviation #2) |
| R-6 | View Applicant Board | Kanban of the job's applicants | Own job | ✅ columns from the job's own pipeline + Rejected/Withdrawn |
| R-7 | Search / Filter / Export Applicants | Narrow down or export the board | On the board | ✅ filter by AI match score + sort · ⏳ search, export |
| R-8 | Move Application Stage | One step ± or Reject; candidate notified; admins notified on hire | Card not final/rejected/withdrawn | ✅ with confirms; allowed over capacity after a warning (deviations #2, #5) |
| R-9 | View Candidate Details / Prior Evaluations / Submit Evaluation | Candidate info, resume, score 1–10 + note, history | Own job's applicant | ✅ (+ AI match score) · 🟡 resume download |
| R-10 | Schedule Interview / Email Candidate | Interview slot + notification; email | Candidate selected | ⏳ |
| R-11 | Profile / Company Profile / Change Password / Delete Own Account | Account self-service | Logged in | ⏳ |
| R-12 | View Analytics | Own jobs' numbers and charts | Logged in | ✅ progress buckets + per-job stages |
| R-13 | View Notifications | New applicants, withdrawals, capacity, closures, reassignments | Logged in | ✅ · ⏳ filter by kind |

### Admin

| ID | Use Case | Description | Pre-conditions | Status |
| :--- | :--- | :--- | :--- | :--- |
| A-1 | View Users / Search / Filter | All accounts by role and status | Logged in as admin | ✅ |
| A-2 | Disable / Enable User | Disabled users cannot log in; their jobs stay live | Target is not an admin | ✅ |
| A-3 | Create Recruiter (Set Temporary Password) | Name, email, company, designation, phone; temporary password shown once | — | ✅ |
| A-4 | Edit Recruiter / Reset Recruiter Password | Update details; new temporary password | Target is a recruiter | ✅ |
| A-5 | Delete Recruiter / Reassign Recruiter Jobs | Soft delete; open jobs must be reassigned to an active recruiter, who is notified | Target is a recruiter | ✅ |
| A-6 | View All Jobs | Every job, any status, with owner and capacity | — | ✅ |
| A-7 | Close Job | Auto-reject open applications, notify candidates and the recruiter | Job published | 🔁 admin *finalizes* (also for recruiter requests); over capacity → keep all or pick exactly `vacancies` (deviation #3) |
| A-8 | View Applicant Pipeline / View Evaluations | Read-only board and evaluations | — | ✅ |
| A-9 | View Dashboard / View Org Analytics | Company-wide numbers (own company only) | — | ✅ + "needs your attention" list |
| A-10 | Login / Logout / Forgot / Reset / Change Password | Account basics | — | ✅ login/logout · 🟡 forgot · ⏳ reset, change |
| A-11 | View Notifications | Hires, close requests, capacity reached | — | ✅ · ⏳ filter by kind |

---

## 🧩 Deviations from UML

The UML set in `Resources/UML` (use case, activity, sequence and class diagrams, 2026-09-20) is the reference design. The `.drawio` files are **not** edited; the build deliberately differs from them here:

| # | UML says | Built | Why |
|---|---|---|---|
| 1 | Fixed stages Applied → Screening → Interview → Offer → Hired, plus Rejected/Withdrawn | **Per-job pipelines**: templates (rows of a PipelineTemplate table — global incl. non-IT ones like *Walk-in / Store staff*, plus each company's own) or custom stages; Applied locked first; final stage locked last (renamable); Rejected / Withdrawn / Offer declined are system columns | Different roles and industries hire differently |
| 2 | **Auto-Close Job** `<<extend>>` Move Application Stage `[all vacancies filled]`; hiring blocked once vacancies are filled | **No automatic close.** Reaching vacancies sends one "capacity reached" notice to the owner + the company's admin; moves over capacity are allowed after a warning confirm | Closing must always be a human decision |
| 3 | Recruiter's Close Job includes Auto-Reject + Notify; Offers stay pending | **Two-step close**: the recruiter *requests* (status `closing`), the company admin *finalizes* (auto-reject open applicants, notify). Over capacity → keep all or keep exactly `vacancies`. Admins can also close directly | Admin oversight of every close |
| 4 | Job lifecycle: Publish, Unpublish, Reopen, Delete `[no applicants]` | Only Save as draft / Publish / Close. No unpublish, reopen or delete | Fewer states; "closed" is final |
| 5 | Move rule: one step ±, Reject from anywhere, **Hired**/Rejected/Withdrawn final | Same rule, on each job's own order; a final-stage card can only go to **Offer declined** (frees the seat). Moves into final/Rejected/Offer declined need a confirm, then a 10-second **Undo** before anything is saved or sent | Offers get turned down in real life |
| 6 | Candidate notified on stage change | Same, plus candidates moved because a stage was removed, and applicants rejected at close (with a reason) | Follows #1 and #3 |
| 7 | Resume scoring not modelled | **AI scoring**: a general score (candidate-visible) and a per-application match score (recruiter/admin only) with a score filter | New requirement |
| 8 | Guest diagram: no public recruiter signup; admin creates recruiters | **Company-aware recruiter signup** *and* admin creation: a signup is matched to an active or pending company (website → name → LinkedIn page; no match = refused), verified by an email code and approved by **that company's admin**, with impersonation flags; an admin-created recruiter verifies their email and sets their own password at first login | Companies bring their own team; the admin stays in control |
| 9 | Email verification before login; no demo accounts | **Email verification built** (6-digit code, 10 min, 5 tries, resend after 60 s) for every account; signup emails appear in the Dev inbox (mock) until B7. **No demo logins:** the 1-click buttons and the role switcher were removed when login moved to the server (B5) — the dev database's demo accounts log in by typing their password; never one for the super-admin | S1 — stops email squatting |
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Not built yet (Change Password planned in B16) | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup/approval emails built (mock outbox → Gmail in B5); event emails in B15 | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. PDF/OCR simulated until B13 | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |
