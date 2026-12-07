# Zizifarm  — Frontend

**Your farm. Always within reach.**

## Project Overview

Zizifarm is an AI-powered livestock and poultry management platform designed to modernize farming operations in Kenya and across Africa.

The application enables farmers and diaspora farm owners to manage independent farming enterprises, supervise workers, monitor production, track finances and access intelligent farming insights.

## Project Objectives

- Digitize livestock and poultry records.
- Enable independent multi-farm management.
- Improve remote supervision and worker accountability.
- Monitor livestock production and health.
- Integrate M-Pesa and Stripe payments.
- Simplify data entry using artificial intelligence.
- Generate downloadable farm reports and receipts.

## Technology Stack

| Technology | Purpose |
|---|---|
| React | Component-based user interface |
| Vite | Development and production builds |
| Tailwind CSS v4 | Responsive styling |
| React Router | Navigation and protected routes |
| Context API | Shared authentication and farm state |
| Recharts | Farm analytics |
| Lucide React | Application icons |
| Socket.IO Client | Real-time notifications |
| Fetch API | Backend communication |
| Vitest | Automated testing |
| React Testing Library | Component testing |

## Supported Farming Enterprises

- Cattle
- Goats
- Sheep
- Poultry
- Pigs

## Core Features

- Email registration and authentication.
- Phone OTP registration and PIN authentication.
- Independent farm registration and switching.
- Farm-specific role-based authorization.
- Individual livestock and batch management.
- Production, health and population records.
- Remote Owner Mode.
- Worker assignments and photographic evidence.
- Expense requests and approvals.
- Financial dashboards.
- M-Pesa and Stripe test payments.
- Anthropic Claude AI Assistant.
- Structured AI Smart Records.
- Human confirmation of AI-generated production drafts.
- PDF reports and payment receipts.
- Real-time notifications.

## Frontend Architecture

The frontend uses a modular architecture consisting of reusable components, custom React hooks, shared contexts, protected routes and a centralized API client.

AppContext manages authentication, farm memberships and Socket.IO connections.

FarmContext manages the active farm and farm-specific role.

The useQuery hook handles data retrieval, while useAction handles mutations and feedback.

## Local Installation

1. Navigate to the client directory using `cd client`.
2. Install dependencies using `npm install`.
3. Create a `.env` file from `.env.example`.
4. Configure the backend and Socket.IO addresses.
5. Start the Express backend and PostgreSQL database.
6. Run `npm run dev` to start the React application.

## Environment Variables

| Variable | Development value |
|---|---|
| VITE_API_BASE_URL | http://localhost:5001/api |
| VITE_SOCKET_URL | http://localhost:5001 |

## Testing

Run frontend tests using `npm test`.

Run tests continuously using `npm run test:watch`.

Build the production application using `npm run build`.

The initial frontend suite defines 24 automated tests covering formatting, forms, API communication and route authorization.

Thunder Client is used for manual backend API testing.

## AI Engineering Patterns

Zizifarm integrates Anthropic Claude through the backend using system prompting, tool calling, the ReAct agent pattern, structured output validation and human-in-the-loop confirmation.

The frontend provides an intuitive interface for farm questions, Smart Records and AI-generated reports.

## Deployment

- Frontend: Vercel
- Backend: Railway
- Database: PostgreSQL
- Continuous integration: GitHub Actions

## Current Limitations

Payment integrations operate in sandbox and test environments only.

Persistent secure sessions, offline synchronization, full Kiswahili interface localization and durable payment recovery remain future enhancements.

The application requires successful automated, manual and external integration testing before commercial use.

**Zizifarm — Empowering African farmers through technology.**