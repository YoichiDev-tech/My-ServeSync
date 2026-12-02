# ServeSync — Project Overview

ServeSync is a hospitality operations SaaS in development. The repository contains a React/Vite frontend and serverless API routes deployed through Vercel.

## Current implementation

- Supabase email/password authentication and user-scoped data access.
- Trial and subscription onboarding flows.
- Stripe Checkout integration for the configured plans.
- Staff and availability workflows.
- Weekly schedule generation through an externally configured Power Automate flow.
- Manager-facing schedule draft and publish workflow.
- Staff email notifications through Resend.
- Vercel serverless deployment configuration and scheduled trial cleanup.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS
- API: Node.js, Express serverless handlers
- Database and authentication: Supabase (PostgreSQL, Auth, RLS)
- Billing: Stripe
- Scheduling automation: Power Automate
- Email: Resend
- Hosting: Vercel

## Required external configuration

The application is not self-contained. A deployment needs correctly configured Supabase project URL and keys, Stripe secrets and price/payment configuration, Resend API key and verified sender address, and the Power Automate scheduling webhook plus shared callback secret. The frontend also needs its public Supabase configuration and the correct deployed API base path.

Never commit .env files, service-role keys, Stripe secrets, Resend keys, or webhook secrets. Configure them in the deployment platform and rotate any credential that has ever been exposed.

## Scheduling callback contract

The Power Automate callback must return a non-empty `schedule` array. Every staff assignment must include one of these identifiers so ServeSync can deliver only that employee's shifts: `staff_id`, `staffId`, `employee_id`, or `employeeId`. Assignments without a matching active staff ID are not emailed. If no assignments can be matched, publishing is rejected and no staff notifications are sent.

A request timeout from the scheduling webhook is treated as an uncertain outcome: availability remains marked as processing because the external flow may still complete. Check the schedule list before submitting another generation request.

Expired trials are marked as `expired` on the profile. The cleanup job must not delete the user's Supabase Auth account or customer data.

## Before accepting paying customers

The current repository should be treated as a pre-release MVP, not as production-certified software. Complete and verify these items in a staging environment:

1. Apply every Supabase migration to a clean project and verify RLS isolation using two independent business accounts.
2. Run authentication, trial expiry, checkout, cancellation, and webhook lifecycle tests with Stripe test mode.
3. Exercise scheduling end to end with a real Power Automate flow, including timeout, retry, duplicate callback, and partial email-delivery scenarios.
4. Verify that staff receive only the schedule information intended for them and that publish retries cannot create confusing duplicate notifications.
5. Test all dashboard modules with empty, malformed, and large datasets.
6. Run npm test, npm run build --prefix ServeSync, and npm run lint --prefix ServeSync, then add automated API and browser-level tests for critical workflows.
7. Complete privacy, data-retention, backup/restore, accessibility, and security reviews before processing real employee data.

## Local development

Install the API dependencies from the repository root and the frontend dependencies from ServeSync/. Run the frontend scripts from that directory. Use staging credentials and test payment mode during development.

## Product scope

ServeSync's first commercial wedge is hospitality staff availability and weekly scheduling. Inventory, advanced reporting, payroll, and forecasting should remain out of the paid product promise until they are implemented and verified.

## Author

Yoichi dev