# About HireLens 👁️🔍

Welcome to **HireLens**, a modern enterprise-grade Recruitment SaaS application designed to replace messy, chaotic hiring spreadsheets with a visually stunning, highly interactive, and structured candidate tracking pipeline.

This document serves as a comprehensive developer manual and architectural guide. It details every aspect of the project—spanning the directory layout, page routing, form verification, custom canvas physics engine animations, state stores, and backend structure—so that both **humans** and **AIs** can instantly grasp the codebase (both theoretically and practically).

---

## 🛠️ Technology Stack & Frameworks

HireLens is architected as a decoupled client-server project built on modern web frameworks:

### 1. Frontend Core (`client/`)
*   **Library:** React 19 (TypeScript `.tsx` / `.ts` codebase).
*   **Build Tool:** Vite (configured for rapid HMR and TS compilation).
*   **Styling & CSS:** Tailwind CSS v4 (`@import "tailwindcss"` in `index.css`) + vanilla CSS for custom keyframe animations and structural layouts.
*   **Animation Engine:** Framer Motion (used for 3D card deck overlays, transition fades, and hardware-accelerated layouts).
*   **Forms & Validation:** React Hook Form + Zod resolvers (provides real-time schema validation with negligible re-render cost).
*   **State Management:** Zustand (configured with session storage persistence to safeguard form wizard inputs against accidental page reloads).
*   **Icons:** Lucide React (vector icons optimized for React).

### 2. Backend Core (`server/`)
*   **Framework:** Node.js + Express (configured with TypeScript).
*   **Security Middlewares:** 
    *   `helmet`: Secures HTTP headers.
    *   `express-rate-limit`: Prevents brute-force credential scans.
    *   `cors`: Manages Cross-Origin Resource Sharing.
    *   `cookie-parser`: Secure HTTP-only cookies.
*   **Cryptography & Auth:** `bcryptjs` for password hashing and `jsonwebtoken` for secure JWT tokens.
*   **Execution Engine:** `tsx` (TypeScript Execute) for running TypeScript files directly in development.

---

## 📂 Project Directory Structure

Below is the directory hierarchy of the HireLens workspace:

```text
HireLens/
├── client/                           # Frontend React App
│   ├── public/                       # Static public assets (videos, images, logos)
│   │   ├── photoes/
│   │   │   └── noBgColor.png        # HireLens transparent brand logo
│   │   └── videos/
│   │       ├── hirelens-intro.mp4    # Main intro gate cinematic video
│   │       └── feture-card/          # Autoplay videos for feature cards
│   │           ├── 1feture-card.mp4
│   │           └── ... (2 to 6)
│   ├── src/                          # Application source code
│   │   ├── assets/                   # Theme assets
│   │   ├── components/               # UI components mapped by landing page section
│   │   │   ├── features/             # Features deck and cards
│   │   │   │   ├── FeatureCard.tsx
│   │   │   │   └── FeaturesSection.tsx
│   │   │   ├── footer/               # Main footer with interactive grids
│   │   │   │   ├── Footer.css
│   │   │   │   └── Footer.tsx
│   │   │   ├── hero/                 # Landing Hero section & canvas matrix
│   │   │   │   ├── HeroCanvas.tsx
│   │   │   │   └── HeroSection.tsx
│   │   │   ├── intro/                # Introductory overlay screen
│   │   │   │   └── IntroGate.tsx
│   │   │   ├── section4/             # Lower call-to-action block
│   │   │   │   ├── FooterCTA.tsx
│   │   │   │   ├── Section4.css
│   │   │   │   ├── Section4.tsx
│   │   │   │   └── TeamShowcase.tsx
│   │   │   ├── team/                 # Team directory with 3D face mesh scan
│   │   │   │   └── TeamSection.tsx
│   │   │   └── work/
│   │   │       └── WorkSection.tsx
│   │   ├── features/                 # Modular business features
│   │   │   └── auth/                 # Authentication features, layouts & forms
│   │   │       ├── AuthLayout.tsx    # Shared glassmorphic sidebar authentication layout
│   │   │       ├── CandidateSignupForm.tsx # 3-step candidate registration wizard
│   │   │       ├── LoginForm.tsx     # Client-validated Login form
│   │   │       ├── RecruiterSignupForm.tsx # 3-step recruiter registration wizard
│   │   │       ├── RoleSelector.tsx  # Dual card choice for candidate/recruiter roles
│   │   │       └── authStore.ts      # Zustand SessionStorage persistence store
│   │   ├── lib/
│   │   │   └── utils.ts              # Tailwind styles merging helpers (cn utility)
│   │   ├── pages/                    # Route-level React Page views
│   │   │   ├── DashboardPage.tsx     # Landing dashboard post-auth (placeholder)
│   │   │   ├── ForgotPasswordPage.tsx# Email password recovery page
│   │   │   ├── LandingPage.tsx       # Landing page controller
│   │   │   ├── NotFoundPage.css      # Styles for 404 owl fly-in & magnifier
│   │   │   └── NotFoundPage.tsx      # Multi-step animated 404 page
│   │   ├── App.css                   # General application styling definitions
│   │   ├── App.tsx                   # Main React entry point & routing configuration
│   │   ├── index.css                 # Global custom CSS styles & Tailwind v4 setup
│   │   └── main.tsx                  # Vite render mount hook
│   ├── tsconfig.json                 # TypeScript base config
│   ├── vite.config.ts                # Vite config specifying plugins
│   └── package.json                  # Frontend dependencies and npm scripts
│
├── server/                           # Backend Node.js Express API
│   ├── tsconfig.json                 # TypeScript compiler configuration
│   └── package.json                  # Express backend dependencies and execution settings
│
└── about_me.md                       # Complete project overview (This file!)
```

---

## 🧭 Page Routing Architecture

Application routes are defined declaratively in [App.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/App.tsx) using `react-router-dom`:

| Path | Element / Component | Access Level | Description |
| :--- | :--- | :--- | :--- |
| `/` | [LandingPage.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/pages/LandingPage.tsx) | Public | Showcase marketing landing page, featuring the intro video gate, dynamic particle canvas, interactive features deck, 3D face mesh team scan, and footer CTAs. |
| `/login` | [LoginForm.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/LoginForm.tsx) | Public | Sign-in interface. Resolves email/password schemas via Zod; mocks login against `user@example.com` / `Password1!`. |
| `/signup` | [RoleSelector.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/RoleSelector.tsx) | Public | Hub for role choice. Routes candidates and recruiters to their respective signup forms. |
| `/signup/candidate` | [CandidateSignupForm.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/CandidateSignupForm.tsx) | Public | Multi-step signup process for candidates seeking a job. |
| `/signup/recruiter` | [RecruiterSignupForm.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/RecruiterSignupForm.tsx) | Public | Multi-step signup process for recruiters or companies hiring talent. |
| `/forgot-password` | [ForgotPasswordPage.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/pages/ForgotPasswordPage.tsx) | Public | Form interface to request a password recovery email link. |
| `/dashboard` | [DashboardPage.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/pages/DashboardPage.tsx) | Private (mocked) | Dashboard landing view. Currently represents the post-authentication screen workspace. |
| `*` | [NotFoundPage.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/pages/NotFoundPage.tsx) | Public | 404 error catch-all. Shows a timed interactive animation featuring an owl character inspecting the digits with a magnifier. |

---

## 🎨 Page-by-Page Technical Breakdown

### 1. The Landing Page Experience (`/`)
The entry point of HireLens utilizes a custom sequence to deliver a high-end cinematic experience.

#### A. The Cinematic Intro Gate ([IntroGate.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/intro/IntroGate.tsx))
*   **Behavior:** When a user visits `/`, the page checks `sessionStorage` for the key `hirelens_intro_seen`. If not found, a full-screen, absolute overlay renders above the page.
*   **Implementation:** Plays the video asset `/videos/hirelens-intro.mp4`.
*   **Controls:** Contains interactive custom buttons to toggle sound (Mute/Unmute) or skip the video entirely. 
*   **State Hook:** Once the video ends or is skipped, the component executes a fade-out CSS translation, updates `sessionStorage` to prevent replaying on refresh, and triggers `onFinish()` to reveal the landing sections. A "Watch Intro" link in the navigation header allows re-triggering this animation.

#### B. Hero Section & Cyber Data Grid Canvas ([HeroSection.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/hero/HeroSection.tsx) & [HeroCanvas.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/hero/HeroCanvas.tsx))
*   **Design:** A sleek layout featuring glowing radial blobs in the background, a transparent header, and clean bold typography stating: *"Ditch the spreadsheets. Hire faster."*
*   **Theory (The Cyber Matrix Particle Canvas):** Behind the text sits an HTML5 `<canvas>` rendering a mathematical network of nodes:
    *   **The Grid System:** Generating a matrix of static intersections spaced by `50px` plus a configurable count of floating "drifter" nodes (`CONFIG.particleCount = 150`).
    *   **Physics (Cursor Repulsion):** Coordinates of the cursor are sent to the canvas. When nodes fall within the mouse radius (`CONFIG.mouseRadius = 180`), the canvas computes the distance vector $\vec{d}$ between the cursor and the node. The node is repelled along this vector with a force inversely proportional to the distance:
        $$\vec{f}_{\text{repel}} = \frac{\text{strength}}{|\vec{d}|} \cdot \hat{d}$$
        This pushes nodes out of the cursor's path, smoothly restoring them back to their baseline coordinate anchors once the cursor departs.
    *   **Lines & Connections:** For every pair of nodes, if the distance is less than the threshold (`CONFIG.connectionDistance = 90`), a line is drawn. The line's opacity is mapped to the distance to create organic fading:
        $$\text{Opacity} = 1.0 - \left( \frac{\text{Distance}}{\text{Threshold}} \right)$$
    *   **Data Packets:** Random nodes display digital labels (like `PKT_42`, `SYS_OK`, `0.8412`) to mimic active streaming analytics.

#### C. Swipeable 3D Features Stack & Grid ([FeaturesSection.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/features/FeaturesSection.tsx) & [FeatureCard.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/features/FeatureCard.tsx))
*   **Mechanic:** Showcase six core value propositions (e.g., *"Post a job in minutes"*, *"See every candidate in one board"*).
*   **Layout Modes:**
    *   **Stack Mode:** The six cards are stacked in a 3D deck utilizing CSS perspective transforms (`perspective: 1200px` and `transformStyle: preserve-3d`). Framer Motion handles swipe/drag actions. Dragging the top card left or right triggers a card-discard exit animation, incrementing `activeIdx` to slide the next card up.
    *   **Grid Mode:** Once all cards have been swiped out, the card stack collapses, and the layout transforms into a responsive 3-column grid. Clicking any card in this grid automatically aggregates them back into the stack view.
*   **Aesthetics:** Each card embeds a corresponding auto-playing, looped video file (`/videos/feture-card/{1-6}feture-card.mp4`) showcasing that specific feature, preventing flat screenshots or empty layout placeholders.

#### D. The 3D Particle Face Mesh Scanner ([TeamSection.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/team/TeamSection.tsx))
*   **Theory (3D-to-2D Matrix Projection):** To show team member details, the section renders a 3D face mesh scan on a canvas using raw math projection (without Three.js).
    *   A grid of $32 \times 32$ coordinates represents a spatial mesh.
    *   **Face Contouring Math:** In the particle loop, the depth coordinates ($z$) are mapped to represent facial features:
        $$z = f(\text{noseSize}, \text{jawWidth}, \text{eyeDepth}, \text{cheekBones}, \dots)$$
    *   **Rotation:** A continuous rotation matrix is applied to the 3D coordinates $(x_3, y_3, z_3)$ around the Y-axis:
        $$x' = x_3 \cos(\theta) - z_3 \sin(\theta)$$
        $$z' = x_3 \sin(\theta) + z_3 \cos(\theta)$$
    *   **Perspective Projection:** Translates $(x', y_3, z')$ into standard 2D canvas drawing coordinates:
        $$\text{projX} = \text{centerX} + \frac{x' \cdot \text{focus}}{z' + \text{cameraOffset}}$$
        $$\text{projY} = \text{centerY} + \frac{y_3 \cdot \text{focus}}{z' + \text{cameraOffset}}$$
    *   This creates an interactive, glowing green neon 3D head scan that rotates when hovering and morphs its shape according to the selected team member's configuration (Jaydeep Prajapati, Harshil Lalluvadiya, or Het Pagi).
*   **Scramble Decryption Text:** The descriptions use the custom [ScrambleText](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/team/TeamSection.tsx#L83) component. It runs a decrypting glitch loop where random letters (`0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ#$@&%*+?_`) resolve into readable English text character-by-character.

#### E. Footer CTA & Rolling Hover Grid ([FooterCTA.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/section4/FooterCTA.tsx) & [Footer.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/components/footer/Footer.tsx))
*   **Visual System:** Implements canvas-based grid matrices displaying rotating geometric shapes (circles, crosses, squares, triangles).
*   **Scroll Interception:** Intercepts page scroll events to calculate the bounding height ratio. The shapes react to this ratio, increasing their rotation speeds and scaling up when they enter the viewport.
*   **Text Roll Interaction:** The headline *"Let's work together!"* features custom letter roll animations. Hovering over a letter translates it upwards to reveal a secondary copy, creating a rolling character animation.

---

### 2. Authentication System & Forms Layout (`/login`, `/signup`)

#### A. Registration Role Selector ([RoleSelector.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/RoleSelector.tsx))
Before creating an account, users are presented with a dual-card glassmorphic layout:
1.  **Candidate Profile Card:** Targeted at job seekers, pointing to `/signup/candidate`.
2.  **Recruiter Profile Card:** Targeted at hiring managers, pointing to `/signup/recruiter`.
The page contains custom minimalist SVG icons, a subtle blue/indigo background glow, and responsive cards.

#### B. The Shared Authentication Layout ([AuthLayout.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/AuthLayout.tsx))
A shared structural framework used by all forms (login, signups, forgot password). It features a two-pane layout:
1.  **Left Action Pane:** A glassmorphic form card containing inputs, labels, validation alerts, and navigation buttons.
2.  **Right Aesthetic Banner:** A wide dark layout featuring a slow-zooming brand watermark, stars, and dark radial glows, providing a premium SaaS feel.

#### C. Candidate Signup Form Wizard ([CandidateSignupForm.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/CandidateSignupForm.tsx))
This wizard splits form submission into three distinct steps to avoid user fatigue:
*   **Step 1: Credentials:** Personal information (First Name, Surname, Father's Name, Email, Mobile).
    *   **Password Validator:** The password field checks requirements in real-time against a criteria list (minimum 8 characters, at least 1 number, and 1 special symbol). Checkmarks transition from red to green as criteria are met.
*   **Step 2: Professional Profile:** Location, job title, experience level (Fresher / 1-2 Year / 3-5 Year / 5+ Year), and a dynamic skill tag creator. Users type a skill, press enter, and it adds a tag that can be dismissed.
*   **Step 3: Verification Attachments:** 
    *   **Profile Image Uploader:** Displays an instant image preview.
    *   **Resume Drag-and-Drop:** Accepts files, checks that sizes do not exceed `5MB`, and displays an iframe preview of the uploaded PDF directly in the browser.
    *   **Social & Submission:** LinkedIn and Portfolio links, work preference choice (Remote, Hybrid, Onsite), and a Terms & Conditions checkbox.
*   **Submitting:** Shows an overlay success screen before navigating to `/dashboard`.

#### D. Recruiter Signup Form Wizard ([RecruiterSignupForm.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/RecruiterSignupForm.tsx))
Similar to the candidate flow, this uses a 3-step wizard:
*   **Step 1: Credentials:** Personal profile (Name, Work Email, Mobile, Password with validator indicators).
*   **Step 2: Company Setup:** Company Logo uploader (with image preview), Company Name, Company Size dropdown (`1-20`, `11-50`, `51-200`, `201-1000`, `1000+`), Designation, Industry, and HQ Location.
*   **Step 3: Company Bio:** LinkedIn/website URLs, a short company description, and Terms acceptance.

#### E. Login Form ([LoginForm.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/LoginForm.tsx))
*   Includes validation indicators (green checkmarks for valid formatting, warning symbols for validation errors).
*   Includes a show/hide toggle for the password field.
*   Authenticates credentials against mock developer defaults: `user@example.com` / `Password1!`.

#### F. Password Recovery ([ForgotPasswordPage.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/pages/ForgotPasswordPage.tsx))
*   Validates format schema via Zod.
*   Submitting the form displays a blue informational toast alert banner confirming: *"An email with reset instructions has been sent."* This toast automatically closes after 5 seconds or via manual dismissal.

---

### 3. State Management & Persistence Store ([authStore.ts](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/authStore.ts))
To prevent data loss if a user refreshes the page during the multi-step signup wizards, HireLens leverages a **Zustand** store configured with storage persistence:
*   **Storage Driver:** Configured to use `sessionStorage` (instead of standard `localStorage`) to clear credentials once the tab/session is closed.
*   **Store Interfaces:** Exposes `candidate` and `recruiter` state schemas containing steps 1, 2, and 3 structures.
*   **Actions:** Mutators include `setCandidateStep1`, `setCandidateStep2`, `setCandidateStep3`, `setRecruiterStep1`, `setRecruiterStep2`, `setRecruiterStep3`, and reset commands (`resetCandidate`, `resetRecruiter`) to clear data upon successful submission.

---

### 4. Interactive 404 Page ([NotFoundPage.tsx](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/pages/NotFoundPage.tsx))
The custom 404 page features a timed, interactive storytelling animation sequence to engage users:

*   **Animation Sequence Steps:**
    *   **Step 0:** The large central `"404"` text fades in immediately on mount.
    *   **Step 1 (Delay 1.2s):** A vector Owl graphic flies into view from the left side of the screen.
    *   **Step 2 (Delay 3.5s):** The Owl lands near the text, tilts its head, and a magnifier lens appears, magnifying the digit `'0'` in `"404"`.
    *   **Step 3 (Delay 6.5s):** An error details card slides up from the bottom containing links to `/` and `/dashboard`.
*   **Animations:**
    *   **Blinking Eyes:** The owl's eyes blink periodically using Framer Motion variants.
    *   **Twinkling Sparkles:** Sparkle vectors float and rotate on the right side of the screen.
    *   **Background Glows:** Neon background gradients pulse slowly.

---

## 💻 Backend Configurations (`server/`)

The backend is configured in `server/package.json` with TypeScript support:
```json
{
  "name": "server",
  "version": "1.0.0",
  "main": "index.js",
  "scripts": {
    "test": "echo \"Error: no test specified\" && exit 1"
  },
  "dependencies": {
    "bcryptjs": "^3.0.3",
    "cookie-parser": "^1.4.7",
    "cors": "^2.8.6",
    "dotenv": "^17.4.2",
    "express": "^5.2.1",
    "express-rate-limit": "^8.5.2",
    "helmet": "^8.2.0",
    "jsonwebtoken": "^9.0.3"
  },
  "devDependencies": {
    "@types/cookie-parser": "^1.4.10",
    "@types/cors": "^2.8.19",
    "@types/express": "^5.0.6",
    "@types/jsonwebtoken": "^9.0.10",
    "@types/node": "^26.1.1",
    "tsx": "^4.23.0",
    "typescript": "^7.0.2"
  }
}
```
*   Configured with TypeScript support.
*   Ready to build secure REST API controllers, JWT authentication middlewares, rate limiters, and helmet integrations.

---

## 💡 Developer Guidelines for AI and Humans

### 1. Style System (Tailwind CSS v4)
*   Tailwind CSS v4 is active. Style definitions use the `@import "tailwindcss";` syntax. Use modern spacing, flexboxes, grid systems, and HSL colors for layout modifications.
*   Maintain the premium theme: dark slate backgrounds (`#0a0a0a`, `bg-neutral-950`), custom cyan glows (`bg-cyan-500/10`), and glassmorphism layouts (`border-white/10 bg-slate-950/80 backdrop-blur-[24px]`).

### 2. State Rules
*   For multi-step inputs, always check or save in [authStore.ts](file:///D:/PROJECTS/1_HireLens/PROJECT/client/src/features/auth/authStore.ts).
*   Avoid standard `localStorage` for credentials to prevent security leaks; use `sessionStorage`.

### 3. File Operations & Documentation Integrity
*   Keep existing code comments.
*   Add descriptive comments when updating features.
*   Do not leave placeholder files or blank images. Ensure media links point to valid assets.

---
*Created on 2026-07-14. HireLens Platform Technical Manual.*
