# Craft Comfort HVAC Business Platform — Cloud Production Deployment Guide
## GitHub + Vercel + Supabase PostgreSQL

**Application:** Craft Comfort HVAC Business Management Platform  
**Target Architecture:** Vercel (Frontend & Serverless API) + Supabase (Cloud PostgreSQL) + GitHub (CI/CD)  
**GitHub Repository:** `https://github.com/Immanuel-58/CRAFT-COMFORT-`  
**Vercel Team Account:** `https://vercel.com/avengers-7dc5`  
**Supabase Project Reference:** `davxrgngdzfhaeutbfgn`  
**Supabase Project URL:** `https://davxrgngdzfhaeutbfgn.supabase.co`  
**Date:** November 28, 2026  

---

## 1. Architecture Overview

```
                               ┌──────────────────────────────────────────────┐
                               │                 Vercel Edge                  │
                               │                                              │
  Browser Client  ───────────► │  - Static Assets / SPA (dist/)               │
  (React 19, Tailwind)         │  - Rewrites: /((?!api/).*) -> /index.html    │
                               │                                              │
                               │  - Serverless API (/api/*) -> api/index.ts   │
                               └──────────────────────┬───────────────────────┘
                                                      │
                                                      │ Encrypted TLS / Pooler (Port 6543)
                                                      ▼
                               ┌──────────────────────────────────────────────┐
                               │             Supabase Cloud                   │
                               │                                              │
                               │  - PostgreSQL 15+ (Project: davxrgngdzfhae…) │
                               │  - 18 Normalized Tables + Indexes + RLS      │
                               │  - Atomic Document Sequences & Financials    │
                               └──────────────────────────────────────────────┘
```

1. **Frontend:** React 19 single-page application built with Vite and Tailwind CSS. Client-side routing with deep link fallback to `/index.html` via `vercel.json`.
2. **Serverless API:** Hosted on Vercel as Node.js Serverless Functions at `/api/index.ts`, handling all authenticated and business workflow endpoints.
3. **Database:** Supabase PostgreSQL with connection pooling. Enforces data integrity, foreign keys, numeric financial precision, and row-level security.
4. **Client-Side Document Exports:** PDF exports (`jspdf` + `html2canvas-pro`) and Excel exports (`exceljs`) execute in-browser with zero filesystem dependencies.

---

## 2. GitHub Integration

### Connect & Push to Remote Repository
```bash
# 1. Initialize git and verify branch
git init
git branch -M main

# 2. Add remote
git remote add origin https://github.com/Immanuel-58/CRAFT-COMFORT-

# 3. Stage verified files (strictly excluding .env, *.db, backups)
git add .

# 4. Commit production deployment code
git commit -m "feat(prod): deploy Craft Comfort HVAC to Vercel and Supabase cloud"

# 5. Push to GitHub
git push -u origin main
```

---

## 3. Supabase Cloud Configuration

### Step 1: Apply Database Schema Migration
1. Log in to the [Supabase Dashboard](https://supabase.com/dashboard/project/davxrgngdzfhaeutbfgn).
2. Open the **SQL Editor**.
3. Load and run the version-controlled migration file:  
   `supabase/migrations/20261128000001_initial_schema.sql`
4. Confirm that all 18 tables are created and Row Level Security is active.

### Step 2: Migrate Existing Data from SQLite
Execute the automated migration script with your connection string:
```bash
$env:DATABASE_URL = "postgresql://postgres.davxrgngdzfhaeutbfgn:[PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
node scripts/migrate_sqlite_to_supabase.ts
```

---

## 4. Vercel Cloud Deployment

### Step 1: Import Project from GitHub
1. In the Vercel Dashboard ([https://vercel.com/avengers-7dc5](https://vercel.com/avengers-7dc5)), click **Add New... → Project**.
2. Select the repository `Immanuel-58/CRAFT-COMFORT-`.
3. Configure the build settings:
   - **Framework Preset:** Vite
   - **Root Directory:** `./`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`

### Step 2: Configure Environment Variables
In the Vercel Project Settings under **Environment Variables**, add:

| Variable Name | Environment | Value / Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | Production, Preview | Supabase connection pooler URI (`port 6543`) |
| `SUPABASE_URL` | Production, Preview | `https://davxrgngdzfhaeutbfgn.supabase.co` |
| `SUPABASE_ANON_KEY` | Production, Preview | Publishable anon key from Supabase Dashboard |
| `SUPABASE_SERVICE_ROLE_KEY`| Production, Preview | Private service-role key (serverless backend only) |
| `NODE_ENV` | Production, Preview | `production` |
| `COOKIE_SECURE` | Production, Preview | `true` (enforces HTTPS secure cookie flag) |
| `TRUST_PROXY` | Production, Preview | `true` (enables accurate client IP from Vercel edge) |

### Step 3: Deploy
Click **Deploy**. Vercel will:
1. Run `npm run build` (`tsc && vite build`).
2. Package the static assets into Vercel Edge Network.
3. Package `api/index.ts` into a serverless function.
4. Assign a production URL (e.g. `https://craft-comfort-*.vercel.app`).

---

## 5. Post-Deployment Verification Checklist

Once deployed to Vercel, verify each module on the live production URL:

- [ ] **First-Run Setup / Authentication:**
  - If no users exist, confirm the Initial Administrator Setup screen appears.
  - Set up primary administrator and verify landing on Dashboard.
  - Verify session cookie has `HttpOnly`, `Secure`, and `SameSite=Lax`.
- [ ] **Dashboard:** Verify all 12 KPI widgets, customer counters, and revenue metrics display accurately.
- [ ] **CRM / Customers:** Create, edit, and search customer records. Verify persistence after page refresh.
- [ ] **Quotations:** Create quote `CC 26-27/002`, add equipment rows, verify 18% inclusive GST calculation.
- [ ] **Quotation to Invoice Conversion:** Convert quote to Tax Invoice; verify pre-tax base rate back-calculation and sequence `02/CC/2026-27`.
- [ ] **Tax Invoices:** Verify CGST/SGST (intra-state) and IGST (inter-state) calculation.
- [ ] **AMC Agreements:** Create contract, verify 4 annual scheduled maintenance visits auto-generated.
- [ ] **PDF & Excel Exports:** Click **Download PDF** and **Download Excel**; verify generated files open without errors.
- [ ] **Security:** Verify unauthorized requests to `/api/admin/users` return HTTP 401/403.
- [ ] **Data Persistence:** Verify records persist across browser reloads and different devices.
