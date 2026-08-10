# HireLens 👁️🔍

> **Modern Enterprise-Grade Recruitment SaaS Platform**  
> Streamline recruitment workflows and replace static hiring spreadsheets with a dynamic, visual, and candidate-centric pipeline.

---

## 📌 Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation (Using npm or bun)](#installation-using-npm-or-bun)
  - [Running Development Servers](#running-development-servers)
- [Environment Configuration](#-environment-configuration)
- [Git & Branching Workflow](#-git--branching-workflow)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🚀 Overview

**HireLens** is an end-to-end recruitment management SaaS solution designed to optimize the hiring lifecycle for candidates, recruiters, and hiring managers. It offers:

- **Interactive Candidate Pipeline Tracking**: Visual stage progression for candidate applications.
- **Role-Based Auth Flow**: Dual-onboarding wizards tailored for Candidates and Recruiters.
- **Glassmorphic & Motion UI**: Responsive UI components powered by Tailwind CSS v4 and Framer Motion.
- **Decoupled Architecture**: Scalable React 19 frontend decoupled from an Express + TypeScript backend.

---

## ✨ Key Features

- 🔐 **Secure Authentication & Onboarding**: Candidate and Recruiter role registration wizards with Zod schema validation.
- 🎨 **Hero Canvas Physics & Intro Gate**: Custom canvas backdrop animations and cinematic intro overlays.
- 📱 **Responsive 3D Feature Cards**: Interactive 3D deck layouts highlighting platform capabilities.
- 👥 **Team Directory Showcase**: Interactive team showcase with animated layout transitions.
- 🔒 **Enterprise Backend Security**: Secured with Helmet HTTP headers, CORS policies, rate limiters, HTTP-only cookie parsing, and JWT token authentication.

---

## 🛠️ Tech Stack

### Frontend (`client/`)
| Technology | Purpose |
| :--- | :--- |
| **React 19** | Core UI library (`TypeScript`) |
| **Vite** | Next-generation build tool & HMR dev server |
| **Tailwind CSS v4** | Modern utility-first CSS styling framework |
| **Framer Motion** | Hardware-accelerated layout and card animations |
| **React Hook Form + Zod** | Form state handling & runtime schema validation |
| **Zustand** | Lightweight client state management with persistence |
| **Lucide React** | Modern vector icon library |

### Backend (`server/`)
| Technology | Purpose |
| :--- | :--- |
| **Node.js + Express** | Web server framework (`TypeScript`) |
| **Security Middlewares** | `helmet`, `express-rate-limit`, `cors`, `cookie-parser` |
| **Auth & Encryption** | `jsonwebtoken` (JWT) & `bcryptjs` password hashing |
| **Execution Engine** | `tsx` (TypeScript Execution Engine) |

---

## 📂 Project Structure

```text
HireLens/
├── client/                           # React Frontend Application
│   ├── public/                       # Static media (intro videos, images, logos)
│   ├── src/                          # Application source code
│   │   ├── assets/                   # Design tokens and themes
│   │   ├── components/               # Landing sections (Hero, Features, Footer, Team)
│   │   ├── features/                 # Auth layouts, sign-up wizards & state stores
│   │   ├── lib/                      # Helper utilities (cn Tailwind merger)
│   │   ├── pages/                    # React Router page views (Dashboard, Auth, 404)
│   │   ├── App.css                   # Global app styles
│   │   ├── App.tsx                   # Main React routing setup
│   │   ├── index.css                 # Global CSS & Tailwind v4 setup
│   │   └── main.tsx                  # React DOM mount point
│   ├── package.json                  # Frontend dependencies and scripts
│   └── vite.config.ts                # Vite build configuration
│
├── server/                           # Express Backend API
│   ├── package.json                  # Server dependencies and scripts
│   └── tsconfig.json                 # Server TypeScript configuration
│
├── .gitignore                        # Global repository ignore rules
├── HowMuchDone.md                    # Detailed developer reference guide
└── README.md                         # Project documentation
```

---

## ⚙️ Getting Started

### Prerequisites

Ensure you have the following installed on your machine:
- **Node.js** (v18.0.0 or higher)
- **npm** (v9.0.0 or higher) OR **bun** (v1.0.0 or higher)
- **Git**

---

### Installation (Using npm or bun)

#### Option A: Using `npm`

1. **Install Frontend Dependencies:**
   ```bash
   cd client
   npm install
   ```

2. **Install Backend Dependencies:**
   ```bash
   cd ../server
   npm install
   ```

---

#### Option B: Using `bun`

1. **Install Frontend Dependencies:**
   ```bash
   cd client
   bun install
   ```

2. **Install Backend Dependencies:**
   ```bash
   cd ../server
   bun install
   ```

---

### Running Development Servers

#### 1. Start the Client (Frontend)

- **Using npm:**
  ```bash
  cd client
  npm run dev
  ```
- **Using bun:**
  ```bash
  cd client
  bun run dev
  ```

> The application frontend will be available at `http://localhost:5173`.

---

#### 2. Start the Server (Backend)

- **Using npm:**
  ```bash
  cd server
  npm run dev
  ```
- **Using bun:**
  ```bash
  cd server
  bun run dev
  ```

> The backend API server will run at `http://localhost:5000`.

---

## 🔑 Environment Configuration

Create `.env` files in both `client/` and `server/` directories based on the provided examples:

### Client (`client/.env`)
```env
VITE_API_BASE_URL=http://localhost:5000/api
```

### Server (`server/.env`)
```env
PORT=5000
NODE_ENV=development
JWT_SECRET=your_jwt_secret_key
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
```

---

## 🌿 Git & Branching Workflow

This project maintains synchronized development branches across the team:

| Branch | Purpose | Status |
| :--- | :--- | :--- |
| `main` | Production & primary stable codebase | Active |
| `jaydeep` | Feature branch for Jaydeep | Identical to `main` |
| `harshil` | Feature branch for Harshil | Identical to `main` |
| `het` | Feature branch for Het | Identical to `main` |

---

## 👥 Team

- **Jaydeep** (`jaydeep`)
- **Harshil** (`harshil`)
- **Het** (`het`)

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for details.
