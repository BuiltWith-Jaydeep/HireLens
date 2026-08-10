# HireLens 👁️🔍 - System Use Case Diagrams

> **Course:** MCA Semester - III (Subject Code: MC03094171)  
> **Subject:** Research Work(Phase-1) / Minor Project  
> **Section:** 3.1 System Design - Use Case Diagrams  
> **Compatible with:** [Draw.io](https://app.diagrams.net/) (`Arrange` > `Insert` > `Advanced` > `Mermaid`)

---

## 📋 How to Use in Draw.io

1. Open **[draw.io](https://app.diagrams.net/)**.
2. Go to top menu: **Arrange** -> **Insert** -> **Advanced** -> **Mermaid**.
3. Clear the default text box and **paste the Mermaid code block** for the diagram you want.
4. Click **Insert** to generate your diagram!

---

## 1. 🌐 Master System Use Case Diagram (HireLens Platform)

```mermaid
flowchart LR
    %% Actors
    subgraph Actors ["👥 System Actors"]
        C["👤 Candidate\n(Job Seeker)"]
        R["💼 Recruiter /\nHiring Manager"]
        S["⚙️ System Admin /\nSecurity Services"]
    end

    %% System Boundary
    subgraph HireLens ["👁️ HireLens Recruitment SaaS System"]
        %% Common & Auth Use Cases
        UC1(["UC-1: Select Account Role"])
        UC2(["UC-2: Register Candidate (3-Step Wizard)"])
        UC3(["UC-3: Register Recruiter (3-Step Wizard)"])
        UC4(["UC-4: Authenticate / Login"])
        UC5(["UC-5: Reset / Recover Password"])
        
        %% Candidate Use Cases
        UC6(["UC-6: Manage Candidate Profile"])
        UC7(["UC-7: Search & Browse Job Openings"])
        UC8(["UC-8: Submit Job Application"])
        UC9(["UC-9: Track Pipeline Application Status"])
        
        %% Recruiter Use Cases
        UC10(["UC-10: Post & Manage Job Listings"])
        UC11(["UC-11: View & Filter Applicants"])
        UC12(["UC-12: Manage Candidate Pipeline Stage"])
        UC13(["UC-13: Schedule & Conduct Interviews"])
        UC14(["UC-14: Manage Team & Collaborator Access"])
        UC15(["UC-15: View Recruitment Analytics & Metrics"])
        
        %% Security & Core System Use Cases
        UC16(["UC-16: Enforce JWT & Rate Limit Security"])
        UC17(["UC-17: Persist Wizard Session Storage"])
    end

    %% Candidate Connections
    C --> UC1
    C --> UC2
    C --> UC4
    C --> UC5
    C --> UC6
    C --> UC7
    C --> UC8
    C --> UC9

    %% Recruiter Connections
    R --> UC1
    R --> UC3
    R --> UC4
    R --> UC5
    R --> UC10
    R --> UC11
    R --> UC12
    R --> UC13
    R --> UC14
    R --> UC15

    %% System Connections
    S --> UC16
    S --> UC17

    %% Relationships
    UC2 -.-|"<<include>>"| UC17
    UC3 -.-|"<<include>>"| UC17
    UC4 -.-|"<<include>>"| UC16
    UC8 -.-|"<<include>>"| UC9
    UC12 -.-|"<<extend>>"| UC11
```

---

## 2. 👤 Candidate Module Use Case Diagram

```mermaid
flowchart LR
    %% Actor
    C["👤 Candidate\n(Job Seeker)"]

    %% System Boundary
    subgraph CandidateModule ["Candidate Portal - HireLens"]
        UC_C1(["Register Account via Wizard"])
        UC_C2(["Save Draft Progress in Session"])
        UC_C3(["Login with Credentials"])
        UC_C4(["Recover / Reset Password"])
        UC_C5(["Manage Candidate Profile & Portfolio"])
        UC_C6(["Browse & Search Job Vacancies"])
        UC_C7(["Submit Job Application"])
        UC_C8(["Upload Resume & Cover Letter"])
        UC_C9(["Track Application Pipeline Progress"])
        UC_C10(["Receive Application Status Alerts"])
    end

    %% Interactions
    C --> UC_C1
    C --> UC_C3
    C --> UC_C4
    C --> UC_C5
    C --> UC_C6
    C --> UC_C7
    C --> UC_C9

    %% Includes & Extends
    UC_C1 -.-|"<<include>>"| UC_C2
    UC_C7 -.-|"<<include>>"| UC_C8
    UC_C9 -.-|"<<extend>>"| UC_C10
```

---

## 3. 💼 Recruiter & Hiring Manager Module Use Case Diagram

```mermaid
flowchart LR
    %% Actor
    R["💼 Recruiter /\nHiring Manager"]

    %% System Boundary
    subgraph RecruiterModule ["Recruiter Dashboard - HireLens"]
        UC_R1(["Register Recruiter & Company Profile"])
        UC_R2(["Login & Authenticate"])
        UC_R3(["Create & Publish Job Openings"])
        UC_R4(["Edit or Close Job Vacancies"])
        UC_R5(["View Candidate Dashboard & Applications"])
        UC_R6(["Filter Candidates by Skills & Experience"])
        UC_R7(["Update Candidate Pipeline Stage"])
        UC_R8(["Schedule Candidate Interviews"])
        UC_R9(["Manage Team Members & Roles"])
        UC_R10(["View Recruitment Analytics & Metrics"])
    end

    %% Interactions
    R --> UC_R1
    R --> UC_R2
    R --> UC_R3
    R --> UC_R5
    R --> UC_R7
    R --> UC_R8
    R --> UC_R9
    R --> UC_R10

    %% Includes & Extends
    UC_R3 -.-|"<<extend>>"| UC_R4
    UC_R5 -.-|"<<include>>"| UC_R6
```

---

## 4. ⚙️ System Administration & Security Module Use Case Diagram

```mermaid
flowchart LR
    %% Actors
    S["⚙️ System Background /\nSecurity Engine"]
    DB[("💾 Database & Session Store")]

    %% System Boundary
    subgraph SystemModule ["Backend Security & Core Engine"]
        UC_S1(["Enforce Rate Limiting & Helmet Headers"])
        UC_S2(["Validate Forms via Zod Schemas"])
        UC_S3(["Hash Passwords with Bcrypt"])
        UC_S4(["Issue & Verify JWT Tokens"])
        UC_S5(["Manage Session Storage Persistence"])
        UC_S6(["Serve Canvas Physics Animations"])
        UC_S7(["Log System Errors & Audit Trails"])
    end

    %% Interactions
    S --> UC_S1
    S --> UC_S2
    S --> UC_S3
    S --> UC_S4
    S --> UC_S5
    S --> UC_S6
    S --> UC_S7

    UC_S4 <--> DB
    UC_S5 <--> DB
```

---

## 📑 Use Case Descriptions Table (For Report Section 3.1)

| Use Case ID | Use Case Name | Primary Actor | Description | Pre-conditions |
| :--- | :--- | :--- | :--- | :--- |
| **UC-1** | Role Selection | Candidate / Recruiter | Allows user to choose between Candidate or Recruiter portal onboarding. | User accesses signup page |
| **UC-2** | Candidate Registration | Candidate | 3-step wizard collecting personal, professional, and preference details. | User selected Candidate role |
| **UC-3** | Recruiter Registration | Recruiter | 3-step wizard collecting recruiter credentials, company info, and hiring scope. | User selected Recruiter role |
| **UC-4** | User Authentication | Candidate / Recruiter | Authenticates user via email and hashed password, issuing JWT. | Account exists |
| **UC-5** | Password Recovery | Candidate / Recruiter | Sends password reset email link for forgotten passwords. | User requests reset |
| **UC-6** | Profile Management | Candidate | Allows candidate to update contact details, portfolio links, and resume. | Candidate logged in |
| **UC-7** | Search & Browse Jobs | Candidate | Filter job listings by role, location, domain, and experience required. | Candidate on platform |
| **UC-8** | Application Submission | Candidate | Candidate submits resume and application to a specific job opening. | Candidate logged in |
| **UC-9** | Pipeline Tracking | Candidate | Real-time status tracker (Applied, Screening, Interview, Offer, Rejected). | Application submitted |
| **UC-10** | Job Listing Management | Recruiter | Create, update, pause, or close job openings. | Recruiter logged in |
| **UC-11** | Applicant Filtering | Recruiter | Filter and search applicants using criteria like skills and experience. | Job posting active |
| **UC-12** | Pipeline Stage Control | Recruiter | Drag-and-drop or toggle candidate stage in recruitment pipeline. | Applications received |
| **UC-13** | Interview Scheduling | Recruiter | Set interview date, time, and review comments for candidates. | Candidate in interview stage |
| **UC-14** | Team Management | Recruiter | Invite team members (e.g. Jaydeep, Harshil, Het) and set access roles. | Admin recruiter logged in |
| **UC-15** | Recruitment Analytics | Recruiter | View metrics on candidate conversion rate, time to hire, and pipeline distribution. | Data available |
| **UC-16** | Security Enforcement | System | Rate-limiting, CORS control, Helmet headers, and JWT verification. | Continuous system operation |
| **UC-17** | Session Persistence | System | Protects form wizard inputs against reload using Zustand session storage. | Active form interaction |
