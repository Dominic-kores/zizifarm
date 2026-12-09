#  Zizifarm — AI-Powered Livestock & Poultry Management System

**Your farm. Always within reach.**

## Project Overview

Zizifarm is a full-stack, AI-powered farm management application designed to empower local farmers and diaspora farm owners in Kenya and across Africa through digital livestock management, remote supervision, financial accountability and intelligent farming insights.

## Problem Statement

- Inefficient manual recordkeeping.
- Limited remote farm supervision.
- Poor financial transparency.
- Inadequate worker accountability.
- Limited access to intelligent farming insights.
- Language barriers in agricultural technology.

## Project Objectives

- Digitize livestock and poultry management.
- Enable remote and multi-farm management.
- Improve financial transparency and worker accountability.
- Integrate M-Pesa and Stripe payments.
- Simplify farm recordkeeping using AI.
- Improve accessibility through English and Kiswahili AI support.
- Promote data-driven farming decisions.

## Core Features

- **Multi-Farm Management:** Create and manage independent farming enterprises.
- **Livestock Management:** Manage cattle, goats, sheep, poultry and pigs.
- **Production Tracking:** Record milk, eggs, wool, feed and weight.
- **Animal Health:** Manage health records and veterinary verification.
- **Remote Owner Mode:** Assign tasks and review photographic evidence.
- **Financial Management:** Track income, expenditure and expense approvals.
- **Payment Integration:** M-Pesa STK Push and Stripe Checkout.
- **Bilingual AI Assistant:** Interact with Anthropic Claude in English and Kiswahili.
- **AI Smart Records:** Convert natural-language inputs into structured production records.
- **AI Sales & Expenses:** Type a sale or purchase in English or Kiswahili; Claude drafts the Finance record and any herd-count change, saved only after the user confirms.
- **Finance Change Alerts:** Compare the last 30 days of sales and spending with the 30 days before, and notify owners and managers of big swings.
- **PDF Reporting:** Generate farm reports, financial statements and payment receipts.
- **Real-Time Notifications:** Receive farm activity updates through Socket.IO.
- **Security:** JWT authentication, OTP verification and farm-specific permissions.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | PostgreSQL, Prisma v6 |
| Authentication | JWT, bcrypt, SMS OTP |
| Artificial Intelligence | Anthropic Claude SDK |
| Payments | M-Pesa Daraja, Stripe |
| SMS | Africa's Talking |
| File Storage | Cloudinary |
| PDF Generation | PDFKit |
| Data Visualization | Recharts |
| Real-Time Communication | Socket.IO |
| API Testing | Thunder Client |
| Automated Testing | Node Test, Jest, Supertest, Vitest |
| Error Monitoring | Sentry |
| Continuous Integration | GitHub Actions |
| Deployment | Vercel, Railway |

## System Architecture

```mermaid
flowchart TD
    A[Farmers and Remote Owners] --> B[React Frontend]
    B --> C[Express REST API]
    C --> D[Authentication and Authorization]
    D --> E[Business Logic]
    E --> F[Prisma ORM]
    F --> G[(PostgreSQL)]
    E --> H[Anthropic Claude AI]
    E --> I[M-Pesa and Stripe]
    E --> J[Cloudinary and SMS]
    E --> K[PDFKit]
    C -->|Socket.IO| B
```

## Application Workflow

```mermaid
flowchart TD
    A[Register or Login] --> B[Create or Select Farm]
    B --> C[Farm Dashboard]
    C --> D[Register Livestock]
    D --> E[Record Production and Health]
    E --> F[Manage Workers and Tasks]
    F --> G[Manage Finances and Payments]
    G --> H[AI Analysis]
    H --> I[Generate PDF Reports]
    I --> J[Monitor Farm Performance]
```

## User Roles

| Role | Responsibility |
|---|---|
| Owner | Farm administration, finances and approvals |
| Manager | Operational management and supervision |
| Worker | Production records and assigned tasks |
| Veterinarian | Animal health and verification |
| Viewer | Authorized read-only access |

## AI Integration

Zizifarm integrates Anthropic Claude to provide intelligent and accessible farm management in both English and Kiswahili.

### AI Capabilities

- Bilingual farm assistance.
- Natural-language production record extraction.
- Natural-language sales and expense drafts, with herd counts updated on confirmation.
- Detection of notable changes in sales and expenditure, in reports and notifications.
- Farm performance analysis.
- Intelligent recommendations.
- AI-generated farm reports.
- Database-grounded responses.

### AI Engineering Patterns

- System prompting.
- Prompt engineering.
- Tool calling.
- Bounded ReAct agent loops.
- Structured output validation.
- Human-in-the-loop confirmation.

### Bilingual Smart Records Example

**English:**

> Group LAYERS-001 produced 420 eggs today.

**Kiswahili:**

> Kundi la kuku LAYERS-001 limetaga mayai 420 leo.

Both statements can be interpreted by Claude to generate a structured production draft:

```json
{
  "targetType": "GROUP",
  "identifier": "LAYERS-001",
  "type": "EGGS",
  "quantity": 420,
  "unit": "COUNT"
}
```

The farmer reviews and confirms the draft before it is saved to the database.

Kiswahili AI support improves accessibility for farmers who prefer communicating in their local language.

## Project Structure

```text
zizifarm-v3/
├── server/
│   ├── prisma/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── utils/
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   └── package.json
├── client/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── config/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── utils/
│   │   └── tests/
│   └── package.json
├── .github/
│   └── workflows/
│       ├── backend-ci.yml
│       └── frontend-ci.yml
├── .gitignore
└── README.md
```

## Installation and Setup

### 1. Clone the Repository

```bash
git clone <repository-url>
cd zizifarm-v3
```

### 2. Backend Setup

```bash
cd server
npm install
```

Create the PostgreSQL database:

```sql
CREATE DATABASE zizifarm_v31;
```

Configure `server/.env` using `.env.example`, including database credentials, authentication secrets and external integration credentials.

```bash
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Backend: http://localhost:5001

### 3. Frontend Setup

```bash
cd client
npm install
```

Create `client/.env`:

```env
VITE_API_BASE_URL=http://localhost:5001/api
VITE_SOCKET_URL=http://localhost:5001
```

Start the frontend:

```bash
npm run dev
```

Frontend: http://localhost:5173

## Testing

Manual API testing is performed using Thunder Client.

### Backend

```bash
npm run test:unit
npm run test:integration
npm run test:coverage
```

Integration tests require a separate testing database.

### Frontend

```bash
npm test
npm run build
```

GitHub Actions automates frontend and backend quality checks.

## Deployment

| Service | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Railway |
| Database | PostgreSQL on Railway |
| Continuous Integration | GitHub Actions |

## Project Links

- **Live Application:** https://zizifarm.vercel.app
- **Backend API:** https://zizifarm-production.up.railway.app
- **GitHub Repository:** https://github.com/Dominic-kores/zizifarm
- **Demonstration Video:** 

## Screenshots

- Landing page and authentication.
- Farm dashboard.
- Livestock management.
- Remote Owner Mode.
- Financial management.
- M-Pesa and Stripe payments.
- English and Kiswahili AI Assistant.
- PDF reports.

## Current Limitations

M-Pesa and Stripe operate in sandbox and test environments. Production security and external integration testing are required before commercial use.



## Author

**Dominic Kores Kisioya**

Full-Stack Software & AI Engineering Capstone Project

GitHub: [Dominic-kores](https://github.com/Dominic-kores/zizifarm)

---

**🌱 Zizifarm — Your farm. Always within reach.**

*Empowering African farmers through technology.*

**Kuwa karibu na shamba lako, popote ulipo.**