# Expense Tracker — Development Documentation

## Table of Contents
1. [Overview](#1-overview)
2. [Tech Stack](#2-tech-stack)
3. [Project Structure](#3-project-structure)
4. [Backend Architecture](#4-backend-architecture)
   - [Security & Authentication](#41-security--authentication)
   - [Data Models](#42-data-models)
   - [Repository Layer](#43-repository-layer)
   - [Service Layer](#44-service-layer)
   - [Controller Layer (REST API)](#45-controller-layer-rest-api)
   - [Database Schema](#46-database-schema)
   - [Configuration & Environment](#47-configuration--environment)
5. [Frontend Architecture](#5-frontend-architecture)
   - [Routing & Guards](#51-routing--guards)
   - [HTTP Interceptor](#52-http-interceptor)
   - [Services](#53-services)
   - [Components](#54-components)
   - [Models](#55-models)
6. [Feature Walkthroughs](#6-feature-walkthroughs)
   - [User Registration & Login](#61-user-registration--login)
   - [Multi-User Groups](#62-multi-user-groups)
   - [Expense Tracking (Variable)](#63-expense-tracking-variable)
   - [Fixed Expenses](#64-fixed-expenses)
   - [Categories & Subcategories](#65-categories--subcategories)
   - [Dashboard & Savings Calculation](#66-dashboard--savings-calculation)
   - [Income Tracking](#67-income-tracking)
   - [Receipt / Image Attachments](#68-receipt--image-attachments)
   - [Web Push Notifications](#69-web-push-notifications)
7. [API Reference](#7-api-reference)
8. [Development Setup](#8-development-setup)

---

## 1. Overview

Expense Tracker is a full-stack personal finance application for a shared household (Priya & Vamsi). It supports:

- Multi-user groups with shared expense data
- Variable (one-time) and fixed (recurring monthly) expense tracking
- Category and subcategory management
- Monthly income recording and automatic savings calculation
- Receipt image attachments on expenses
- Dashboard with a SVG pie chart breakdown
- Web push notifications (daily & weekend reminders)

The backend is a single Spring Boot JAR that also serves the compiled Angular frontend as static files, making the whole app a single deployable artifact on port 8080.

---

## 2. Tech Stack

### Backend
| Layer | Technology |
|---|---|
| Language | Java 21 |
| Framework | Spring Boot 3.3.0 |
| ORM | Spring Data JPA (Hibernate) |
| Database | MySQL / MariaDB |
| Security | Spring Security + JWT (JJWT 0.12.6) |
| Push Notifications | Web Push (nl.martijndwars 5.1.1) + Bouncy Castle |
| Build | Maven |

### Frontend
| Layer | Technology |
|---|---|
| Language | TypeScript 5.7 |
| Framework | Angular 19.2.25 (standalone components) |
| UI Library | Angular Material 19.2.19 |
| State / Async | RxJS 7.8 (BehaviorSubject, Subject) |
| Forms | Angular Reactive Forms |
| PWA | @angular/service-worker |
| Build | Angular CLI 19.2.27 + Vite |
| Styling | SCSS + Angular Material theming |

---

## 3. Project Structure

```
expense-tracker/
├── backend/
│   └── src/main/
│       ├── java/com/expensetracker/
│       │   ├── ExpenseTrackerApplication.java   # Entry point
│       │   ├── config/
│       │   │   ├── SecurityConfig.java          # Spring Security + JWT filter chain
│       │   │   ├── CorsConfig.java              # CORS rules
│       │   │   └── WebConfig.java               # SPA static file serving
│       │   ├── controller/
│       │   │   ├── AuthController.java
│       │   │   ├── ExpenseController.java
│       │   │   ├── FixedExpenseController.java
│       │   │   ├── SalaryController.java
│       │   │   ├── CategoryController.java
│       │   │   ├── SubcategoryController.java
│       │   │   └── PushController.java
│       │   ├── dto/
│       │   │   ├── LoginRequest.java
│       │   │   ├── RegisterRequest.java
│       │   │   ├── AuthResponse.java
│       │   │   ├── SalaryRequestDTO.java
│       │   │   └── SummaryDTO.java
│       │   ├── model/
│       │   │   ├── User.java
│       │   │   ├── Group.java
│       │   │   ├── Expense.java
│       │   │   ├── FixedExpense.java
│       │   │   ├── Category.java
│       │   │   ├── Subcategory.java
│       │   │   ├── MonthlySalary.java
│       │   │   └── PushSubscription.java
│       │   ├── repository/          # JpaRepository interfaces
│       │   ├── security/
│       │   │   ├── JwtUtil.java
│       │   │   ├── JwtAuthFilter.java
│       │   │   └── UserDetailsServiceImpl.java
│       │   └── service/
│       │       ├── ExpenseService.java
│       │       └── PushNotificationService.java
│       └── resources/
│           ├── application.properties
│           ├── schema.sql           # DDL (runs on every startup)
│           ├── data.sql             # Seed data (group 1, default categories)
│           └── static/              # Angular build output goes here
└── frontend/
    └── src/app/
        ├── app.routes.ts
        ├── app.config.ts
        ├── components/
        │   ├── login/
        │   ├── dashboard/
        │   ├── expense-list/
        │   ├── expense-form/
        │   ├── fixed-expenses/
        │   ├── fixed-expense-form/
        │   ├── categories/
        │   └── category-form/
        ├── services/
        │   ├── auth.service.ts
        │   ├── expense.service.ts
        │   └── push-notification.service.ts
        ├── models/
        │   └── expense.model.ts
        ├── guards/
        │   └── auth.guard.ts
        └── interceptors/
            └── auth.interceptor.ts
```

---

## 4. Backend Architecture

### 4.1 Security & Authentication

**JWT Flow**

1. User logs in → `AuthController` validates credentials with BCrypt → generates JWT via `JwtUtil.generate(email, groupId)`.
2. JWT contains two claims: `sub` (username/email) and `groupId`.
3. Every subsequent request carries `Authorization: Bearer <token>`.
4. `JwtAuthFilter` (runs before Spring's auth filter) intercepts each request:
   - Parses and validates the token.
   - Loads `UserDetails` from DB via `UserDetailsServiceImpl`.
   - Populates `SecurityContextHolder` so downstream code knows who is calling.
5. Controllers extract `groupId` from the JWT claims to scope all DB queries to the authenticated group.

**Key files:**
- [backend/src/main/java/com/expensetracker/security/JwtUtil.java](backend/src/main/java/com/expensetracker/security/JwtUtil.java)
- [backend/src/main/java/com/expensetracker/security/JwtAuthFilter.java](backend/src/main/java/com/expensetracker/security/JwtAuthFilter.java)
- [backend/src/main/java/com/expensetracker/config/SecurityConfig.java](backend/src/main/java/com/expensetracker/config/SecurityConfig.java)

**Public routes** (no JWT required): `/api/auth/**`, `/api/push/public-key`, all static files.

**Token expiry:** 24 hours (configured via `jwt.expiration.ms=86400000`).

---

### 4.2 Data Models

#### User
[backend/src/main/java/com/expensetracker/model/User.java](backend/src/main/java/com/expensetracker/model/User.java)

Implements Spring's `UserDetails`. Stores `username` (unique), BCrypt-hashed `password`, and a `ManyToOne` reference to a `Group`. The `group` is fetched EAGERLY so it is always available after login.

#### Group
[backend/src/main/java/com/expensetracker/model/Group.java](backend/src/main/java/com/expensetracker/model/Group.java)

Minimal entity: just `id` and `name`. The `name` acts as a shared invite key — two users registering with the same `groupName` end up in the same group.

#### Expense
[backend/src/main/java/com/expensetracker/model/Expense.java](backend/src/main/java/com/expensetracker/model/Expense.java)

One-time variable expenses. Key fields:

| Field | Type | Notes |
|---|---|---|
| `title` | String | Required, max 100 chars |
| `amount` | BigDecimal | Required, ≥ 0.01, 10 digits / 2 decimals |
| `category` | String | References `Category.value` |
| `date` | LocalDate | Required |
| `notes` | String | Optional, max 255 |
| `subcategory` | String | Optional, max 100 |
| `imageData` | String | Optional, base64 JPEG stored as MEDIUMTEXT |
| `groupId` | Long | Set server-side from JWT; never trusted from client |

#### FixedExpense
[backend/src/main/java/com/expensetracker/model/FixedExpense.java](backend/src/main/java/com/expensetracker/model/FixedExpense.java)

Recurring monthly costs (rent, insurance, subscriptions). Same shape as `Expense` but without `date` or `imageData`.

#### Category
[backend/src/main/java/com/expensetracker/model/Category.java](backend/src/main/java/com/expensetracker/model/Category.java)

Global (not group-scoped). Fields: `value` (unique key, e.g. `FOOD`), `label` (display name), `icon` (Material icon name), `color` (hex), `isIncome` (marks credit/refund categories).

Default categories seeded by `data.sql`: FOOD, TRANSPORT, HOUSING, ENTERTAINMENT, HEALTH, SHOPPING, OTHER, REFUND.

#### Subcategory
[backend/src/main/java/com/expensetracker/model/Subcategory.java](backend/src/main/java/com/expensetracker/model/Subcategory.java)

Optional granular labels under a category (e.g. "Tim Hortons" under FOOD). Unique constraint on `(categoryValue, name)`.

#### MonthlySalary
[backend/src/main/java/com/expensetracker/model/MonthlySalary.java](backend/src/main/java/com/expensetracker/model/MonthlySalary.java)

One record per `(groupId, month, year)`. Stores `priyaSalary` and `vamsiSalary` as `BigDecimal`. Unique constraint prevents duplicates; `SalaryController` upserts using `findByGroupIdAndMonthAndYear`.

#### PushSubscription
[backend/src/main/java/com/expensetracker/model/PushSubscription.java](backend/src/main/java/com/expensetracker/model/PushSubscription.java)

Stores Web Push API device subscriptions: `endpoint` (unique), `p256dh` (public key), `auth` (auth secret). Stale subscriptions (HTTP 404/410 from push service) are auto-deleted.

---

### 4.3 Repository Layer

All repositories extend `JpaRepository<Entity, Long>`. Custom query methods use Spring Data's method-name derivation or explicit JPQL.

Key custom methods:

| Repository | Method | Purpose |
|---|---|---|
| `ExpenseRepository` | `findByGroupIdAndDateBetweenOrderByDateDesc` | Date-range filter with group isolation |
| `ExpenseRepository` | `findByIdAndGroupId` | Ensures an expense belongs to the caller's group before returning |
| `ExpenseRepository` | `countByCategory` | Safety check before deleting a category |
| `MonthlySalaryRepository` | `findByGroupIdAndMonthAndYear` | Upsert lookup for salary records |
| `SubcategoryRepository` | `findByCategoryValueOrderByNameAsc` | Autocomplete data sorted alphabetically |
| `PushSubscriptionRepository` | `deleteByEndpoint` | Remove stale subscriptions |

---

### 4.4 Service Layer

#### ExpenseService
[backend/src/main/java/com/expensetracker/service/ExpenseService.java](backend/src/main/java/com/expensetracker/service/ExpenseService.java)

Handles all variable expense business logic. `getAll()` supports three date-filtering modes:
1. `month` + `year` → first/last day of that month
2. `startDate` + `endDate` → explicit range
3. No params → all expenses for the group

`getSummary()` returns a `SummaryDTO` with total amount, count, and a `Map<categoryValue, total>` breakdown used by the dashboard pie chart.

#### PushNotificationService
[backend/src/main/java/com/expensetracker/service/PushNotificationService.java](backend/src/main/java/com/expensetracker/service/PushNotificationService.java)

Manages VAPID-based Web Push. Two `@Scheduled` methods:

| Method | Cron | Effective time |
|---|---|---|
| `sendEveningReminder()` | `0 0 9 * * *` (UTC) | 8 PM CST / 9 PM CDT |
| `sendWeekendNoonReminder()` | `0 0 17 * * SAT,SUN` (UTC) | 12 PM CST/CDT (weekends) |

Each call iterates all `PushSubscription` records and sends a JSON payload with title, body, icon, and action URL. If the push service returns 404 or 410, the subscription is deleted automatically.

---

### 4.5 Controller Layer (REST API)

All controllers under `/api/**` require a valid JWT except for the auth and push-key routes.

The authenticated user's `groupId` is extracted from the JWT inside each controller method like this:

```java
Claims claims = jwtUtil.parse(token);
Long groupId = claims.get("groupId", Long.class);
```

This ensures clients can never access or modify another group's data even if they craft a valid token for a different user — the groupId in the JWT was set by the server at login time.

#### AuthController — `/api/auth`
[backend/src/main/java/com/expensetracker/controller/AuthController.java](backend/src/main/java/com/expensetracker/controller/AuthController.java)

| Endpoint | Logic |
|---|---|
| `POST /register` | 1. Check username uniqueness. 2. Find or create group by `groupName`. 3. Hash password with BCrypt. 4. Save user. 5. Return JWT + groupName. |
| `POST /login` | 1. Load user by username. 2. BCrypt match. 3. Return JWT + groupName or 401. |

#### ExpenseController — `/api/expenses`
[backend/src/main/java/com/expensetracker/controller/ExpenseController.java](backend/src/main/java/com/expensetracker/controller/ExpenseController.java)

Standard CRUD. `groupId` is always injected server-side — the client never sends it. `PUT` preserves `groupId` by copying it from the existing DB record rather than trusting the request body.

#### FixedExpenseController — `/api/fixed-expenses`
[backend/src/main/java/com/expensetracker/controller/FixedExpenseController.java](backend/src/main/java/com/expensetracker/controller/FixedExpenseController.java)

Same pattern as `ExpenseController`, no date or image fields.

#### SalaryController — `/api/salaries`
[backend/src/main/java/com/expensetracker/controller/SalaryController.java](backend/src/main/java/com/expensetracker/controller/SalaryController.java)

`POST /` is an upsert: if a salary record exists for `(groupId, month, year)` it updates it, otherwise creates a new one.

#### CategoryController — `/api/categories`
[backend/src/main/java/com/expensetracker/controller/CategoryController.java](backend/src/main/java/com/expensetracker/controller/CategoryController.java)

Categories are global (shared across all groups). On create, the `value` is derived from `label` by uppercasing and replacing non-alphanumeric characters with underscores. Delete is blocked if any expense or fixed expense currently uses that category (checked via `countByCategory`).

#### SubcategoryController — `/api/subcategories`
[backend/src/main/java/com/expensetracker/controller/SubcategoryController.java](backend/src/main/java/com/expensetracker/controller/SubcategoryController.java)

Subcategories are also global. `GET /?category=FOOD` returns all subcategories for that category value, sorted alphabetically.

#### PushController — `/api/push`
[backend/src/main/java/com/expensetracker/controller/PushController.java](backend/src/main/java/com/expensetracker/controller/PushController.java)

Exposes VAPID public key (no auth needed by the Service Worker), subscription management, and a test endpoint.

---

### 4.6 Database Schema

[backend/src/main/resources/schema.sql](backend/src/main/resources/schema.sql)

Schema is managed manually via `schema.sql` (Hibernate DDL-auto is disabled). The file runs on every startup with `IF NOT EXISTS` guards, making it safe to re-run. `ALTER TABLE` statements handle additive schema evolution (adding columns to existing tables).

**Tables:**

| Table | Purpose |
|---|---|
| `groups` | Multi-user groups |
| `users` | Accounts with FK to `groups` |
| `categories` | Global expense category definitions |
| `expenses` | Variable one-time expenses (group-scoped) |
| `fixed_expenses` | Recurring monthly expenses (group-scoped) |
| `monthly_salaries` | Monthly income per group/month/year |
| `push_subscriptions` | Web Push device subscriptions |
| `subcategories` | Nested labels under categories |

[backend/src/main/resources/data.sql](backend/src/main/resources/data.sql)

Seeds:
- Group 1 named "Priya & Vamsi"
- Default categories (FOOD, TRANSPORT, HOUSING, etc.) with icons and colors
- Common subcategories (Tim Hortons, Subway, Netflix, Gas Station, etc.)

---

### 4.7 Configuration & Environment

[backend/src/main/resources/application.properties](backend/src/main/resources/application.properties)

All sensitive values come from environment variables:

| Env Var | Used For |
|---|---|
| `DB_USERNAME` | MySQL username |
| `DB_PASSWORD` | MySQL password |
| `JWT_SECRET` | JWT signing key (must be ≥ 32 characters) |
| `VAPID_PUBLIC_KEY` | Web Push public key (optional) |
| `VAPID_PRIVATE_KEY` | Web Push private key (optional) |

`spring.sql.init.mode=always` ensures `schema.sql` and `data.sql` run on startup. Both files are idempotent (INSERT IGNORE / IF NOT EXISTS).

---

## 5. Frontend Architecture

### 5.1 Routing & Guards

[frontend/src/app/app.routes.ts](frontend/src/app/app.routes.ts)

| Route | Component | Protected |
|---|---|---|
| `/login` | LoginComponent | No |
| `/` | → redirects to `/dashboard` | — |
| `/dashboard` | DashboardComponent | Yes |
| `/expenses` | ExpenseListComponent | Yes |
| `/fixed-expenses` | FixedExpensesComponent | Yes |
| `/categories` | CategoriesComponent | Yes |

`authGuard` checks `AuthService.isLoggedIn` (non-null token in localStorage). Unauthenticated users are redirected to `/login`.

[frontend/src/app/app.config.ts](frontend/src/app/app.config.ts) registers the `authInterceptor` globally, the Service Worker (production only), and Material providers.

---

### 5.2 HTTP Interceptor

[frontend/src/app/interceptors/auth.interceptor.ts](frontend/src/app/interceptors/auth.interceptor.ts)

Clones every outgoing request and adds `Authorization: Bearer <token>`. On a 401 response it calls `AuthService.logout()` which clears localStorage and redirects to `/login`.

---

### 5.3 Services

#### AuthService
[frontend/src/app/services/auth.service.ts](frontend/src/app/services/auth.service.ts)

Thin wrapper around the auth API. Stores `token`, `username`, and `groupName` in `localStorage` after a successful login or register. All other services depend on the token being present for the interceptor to work.

#### ExpenseService
[frontend/src/app/services/expense.service.ts](frontend/src/app/services/expense.service.ts)

Central data service. Key design patterns:

- **`onRefresh$` Subject**: Components that modify data call `notifyRefresh()`. Any component subscribed to `onRefresh$` reloads its data. This keeps the dashboard in sync when expense-list adds a record.
- **`period$` BehaviorSubject**: Tracks the currently selected month/year. Dashboard and list components subscribe to it so they all show the same period.
- **`categories$` BehaviorSubject**: Categories are fetched once and cached. Subscribed components get instant updates when categories change.

#### PushNotificationService
[frontend/src/app/services/push-notification.service.ts](frontend/src/app/services/push-notification.service.ts)

Bridges Angular's `SwPush` (Service Worker Push) with the backend:
1. `enable()`: Fetches VAPID public key → calls `SwPush.requestSubscription()` → POSTs the `PushSubscription` object to `/api/push/subscribe`.
2. `disable()`: DELETEs from backend → calls `SwPush.unsubscribe()`.
3. Exposes an `enabled` Angular Signal for reactive UI toggling.

---

### 5.4 Components

#### LoginComponent
[frontend/src/app/components/login/login.component.ts](frontend/src/app/components/login/login.component.ts)

Dual-mode (login / register) form. Register mode shows an additional `groupName` field. On success, navigates to `/dashboard`. Displays server-side error messages inline.

#### DashboardComponent
[frontend/src/app/components/dashboard/dashboard.component.ts](frontend/src/app/components/dashboard/dashboard.component.ts)

The main view. Loads data in parallel on init and on `onRefresh$` / `period$` changes.

**Savings calculation:**
```
Savings = (priyaSalary + vamsiSalary) + creditsTotal - fixedTotal - actualTotal
```
Where:
- `creditsTotal` = sum of variable + fixed expenses where `category.isIncome === true`
- `fixedTotal` = sum of fixed expenses where `category.isIncome === false`
- `actualTotal` = sum of variable expenses where `category.isIncome === false`

**Pie chart:** SVG paths generated by `buildPieChart()`. Each category's slice angle is proportional to its share of the combined (variable + fixed) total. Income categories are excluded from the chart.

#### ExpenseListComponent
[frontend/src/app/components/expense-list/expense-list.component.ts](frontend/src/app/components/expense-list/expense-list.component.ts)

Tabular view of variable expenses. Supports:
- Date range filter (start/end date pickers; default = current month)
- Category dropdown filter
- Inline image preview for expenses with receipts
- Opens `ExpenseFormComponent` dialog for add/edit

#### ExpenseFormComponent
[frontend/src/app/components/expense-form/expense-form.component.ts](frontend/src/app/components/expense-form/expense-form.component.ts)

Dialog form for creating and editing variable expenses. Notable implementation details:

- **Subcategory autocomplete**: Filters the subcategory list by the current `title` value.
- **Image upload**: Uses `FileReader` to read the file → draws on a `Canvas` capped at 1024px wide → exports as JPEG at 75% quality → stores the resulting base64 string in the form.
- **Date formatting**: Converts `Date` object to `YYYY-MM-DD` string before sending to the API.

#### FixedExpensesComponent / FixedExpenseFormComponent
[frontend/src/app/components/fixed-expenses/](frontend/src/app/components/fixed-expenses/)

Same pattern as variable expenses but without a date picker or image upload. Default category is HOUSING instead of FOOD.

#### CategoriesComponent
[frontend/src/app/components/categories/categories.component.ts](frontend/src/app/components/categories/categories.component.ts)

Expandable list. Clicking a category row reveals its subcategories and an input to add new ones. Delete is blocked by the backend if the category is in use (returns a 400 with an error message shown to the user).

#### CategoryFormComponent
[frontend/src/app/components/category-form/category-form.component.ts](frontend/src/app/components/category-form/category-form.component.ts)

Dialog for creating and editing categories. The `value` field is always derived server-side from `label` — the frontend does not send a `value` on create.

---

### 5.5 Models

[frontend/src/app/models/expense.model.ts](frontend/src/app/models/expense.model.ts)

TypeScript interfaces mirroring the backend DTOs: `Expense`, `FixedExpense`, `Category`, `Subcategory`, `MonthlySalary`, `Summary`.

Also exports `CATEGORIES` (default category array) and `CATEGORY_COLORS` (value → hex map) used for consistent coloring across components before category data loads from the API.

---

## 6. Feature Walkthroughs

### 6.1 User Registration & Login

**Register:**
1. Angular `LoginComponent` POSTs `{ username, password, groupName }` to `/api/auth/register`.
2. `AuthController` checks username uniqueness, finds or creates the group, saves the user with a BCrypt-hashed password.
3. Generates a JWT with `sub=username` and `groupId=<group.id>`.
4. Angular stores `token`, `username`, `groupName` in localStorage and navigates to `/dashboard`.

**Login:**
1. `AuthController` loads the user by username, runs BCrypt comparison.
2. On match, generates JWT and returns `AuthResponse`.
3. Same localStorage storage and navigation as register.

---

### 6.2 Multi-User Groups

Groups act as shared workspaces. Both users register with the same `groupName` (e.g. "Priya & Vamsi"). The first registration creates the group; the second registration finds it and joins. All expenses, fixed expenses, and salaries are stored with `groupId` and only returned to users whose JWT contains that `groupId`.

This means even if two different groups have identical usernames (unlikely but possible), their data remains fully isolated.

---

### 6.3 Expense Tracking (Variable)

- Expenses are created from `ExpenseListComponent` via the `ExpenseFormComponent` dialog.
- The form sends a validated `Expense` JSON to `POST /api/expenses`.
- The backend sets `groupId` from the JWT and persists via `ExpenseService.create()`.
- `notifyRefresh()` is called on success, triggering a reload in the expense list and dashboard.

**Date filtering:**
- Default view shows the current month.
- User can pick a custom start/end date range via the date pickers.
- The service sends `startDate`/`endDate` query params when custom range is active, or `month`/`year` for the standard view.

---

### 6.4 Fixed Expenses

Managed in the `/fixed-expenses` route. They have no date (they repeat every month by definition). They appear in the dashboard's fixed expense total every month regardless of the selected period.

The pie chart on the dashboard merges fixed and variable amounts by category so the full monthly picture is visible.

---

### 6.5 Categories & Subcategories

Categories are global. Any change made in `/categories` affects all users (by design, since both users share the same household categories).

**Creating a category:**
1. User fills in label, icon, and color in `CategoryFormComponent`.
2. Frontend POSTs `{ label, icon, color, isIncome }` to `POST /api/categories`.
3. Backend derives `value` from label (uppercase + underscores) and checks uniqueness.
4. `CategoryController` saves and returns the new category.
5. `ExpenseService.loadCategories()` is called to refresh the cached list in all components.

**Deleting a category:**
The backend calls `countByCategory(value)` on both expense and fixed expense repositories. If count > 0, it returns `400 Bad Request` with an error message.

---

### 6.6 Dashboard & Savings Calculation

The dashboard loads four things in parallel on init:
1. Categories (from `ExpenseService.categories$`)
2. Monthly salary for the selected period
3. All fixed expenses
4. Expense summary for the selected period

**Pie chart generation (`buildPieChart`):**
- Takes `categoryBreakdown` from the summary DTO and the list of fixed expenses.
- Merges them by category value.
- Filters out income categories (`isIncome === true`).
- Converts amounts to angles (proportion × 360°) and builds SVG `<path>` elements using polar-to-cartesian math.
- Returns `{ path, color, label, amount, percentage }[]` for rendering.

**Period navigation:**
The `period$` BehaviorSubject in `ExpenseService` is the single source of truth for the current month/year. The dashboard's month/year picker calls `ExpenseService.setPeriod()` which updates the subject and triggers reactive reloads in all subscribing components.

---

### 6.7 Income Tracking

Monthly salary is stored separately in `monthly_salaries` rather than as expense categories (though refunds/credits that come through as expense entries use `isIncome: true` categories like REFUND).

The dashboard shows two salary input fields (Priya & Vamsi). Changing them calls `SalaryController.POST /api/salaries` which upserts for the current month/year.

Credits (expenses in income categories) are tracked as `creditsTotal` and added to total income in the savings formula.

---

### 6.8 Receipt / Image Attachments

Implemented fully client-side before upload:

1. User selects an image file in `ExpenseFormComponent`.
2. `FileReader.readAsDataURL()` reads the file into memory.
3. An `Image` element loads the data URL to get natural dimensions.
4. A `Canvas` is created at `min(naturalWidth, 1024)` × proportional height.
5. `ctx.drawImage()` scales the image down.
6. `canvas.toDataURL('image/jpeg', 0.75)` produces a compressed base64 string.
7. The base64 string is stored in the `imageData` field of the expense.

Backend stores `imageData` as `MEDIUMTEXT` (up to ~16 MB). The expense list shows a thumbnail inline; clicking opens the full image.

---

### 6.9 Web Push Notifications

Uses the Web Push Protocol (VAPID):

**Setup (one-time):**
- Generate a VAPID key pair and set `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` environment variables.

**Subscription flow:**
1. User toggles notifications on the dashboard.
2. `PushNotificationService.enable()` fetches the VAPID public key from `/api/push/public-key`.
3. Browser's `PushManager.subscribe()` is called (via Angular's `SwPush`).
4. The resulting `PushSubscription` (endpoint + keys) is POSTed to `/api/push/subscribe`.
5. Backend saves to `push_subscriptions` table.

**Delivery:**
- `PushNotificationService` on the backend has two `@Scheduled` methods.
- Each run loads all subscriptions and calls the Web Push library to send a JSON payload.
- The Service Worker on the client intercepts the push event and shows a browser notification.
- Clicking the notification opens the app.

**Cleanup:**
If the push endpoint returns HTTP 404 or 410 (subscription no longer valid), the subscription record is deleted from the database automatically.

---

## 7. API Reference

All endpoints under `/api/**` require `Authorization: Bearer <token>` except where noted.

### Authentication
| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/api/auth/register` | No | `{ username, password, groupName }` | `{ token, username, groupName }` |
| POST | `/api/auth/login` | No | `{ username, password }` | `{ token, username, groupName }` or 401 |

### Expenses
| Method | Path | Query Params | Request Body | Response |
|---|---|---|---|---|
| GET | `/api/expenses` | `month`, `year` OR `startDate`, `endDate` | — | `Expense[]` |
| GET | `/api/expenses/summary` | `month`, `year` | — | `{ total, count, categoryBreakdown }` |
| GET | `/api/expenses/{id}` | — | — | `Expense` or 404 |
| POST | `/api/expenses` | — | `Expense` | 201 + `Expense` |
| PUT | `/api/expenses/{id}` | — | `Expense` | `Expense` or 404 |
| DELETE | `/api/expenses/{id}` | — | — | 204 or 404 |

### Fixed Expenses
| Method | Path | Request Body | Response |
|---|---|---|---|
| GET | `/api/fixed-expenses` | — | `FixedExpense[]` |
| POST | `/api/fixed-expenses` | `FixedExpense` | 201 + `FixedExpense` |
| PUT | `/api/fixed-expenses/{id}` | `FixedExpense` | `FixedExpense` or 404 |
| DELETE | `/api/fixed-expenses/{id}` | — | 204 or 404 |

### Salaries
| Method | Path | Query Params | Request Body | Response |
|---|---|---|---|---|
| GET | `/api/salaries` | `month` (req), `year` (req) | — | `MonthlySalary` |
| POST | `/api/salaries` | — | `{ month, year, priyaSalary, vamsiSalary }` | `MonthlySalary` |

### Categories
| Method | Path | Request Body | Response |
|---|---|---|---|
| GET | `/api/categories` | — | `Category[]` |
| POST | `/api/categories` | `{ label, icon, color, isIncome }` | `Category` or 400 |
| PUT | `/api/categories/{id}` | `{ label, icon, color }` | `Category` or 400/404 |
| DELETE | `/api/categories/{id}` | — | 204 or 400 (in use) |

### Subcategories
| Method | Path | Query Params | Request Body | Response |
|---|---|---|---|---|
| GET | `/api/subcategories` | `category` (categoryValue) | — | `Subcategory[]` |
| POST | `/api/subcategories` | — | `{ categoryValue, name }` | `Subcategory` or 400 |
| DELETE | `/api/subcategories/{id}` | — | — | 204 |

### Push Notifications
| Method | Path | Auth | Request Body | Response |
|---|---|---|---|---|
| GET | `/api/push/public-key` | No | — | `string` |
| POST | `/api/push/subscribe` | No | `{ endpoint, keys: { p256dh, auth } }` | `{ success: true }` |
| DELETE | `/api/push/unsubscribe` | No | `{ endpoint }` | `{ success: true }` |
| POST | `/api/push/test` | No | — | `{ sent: true }` |

---

## 8. Development Setup

### Prerequisites
- Java 21
- Maven 3.9+
- Node.js 20+ / npm 10+
- MySQL 8+ or MariaDB 10.6+

### Environment Variables (backend)

```
DB_USERNAME=root
DB_PASSWORD=<your_password>
JWT_SECRET=<at_least_32_random_characters>
VAPID_PUBLIC_KEY=<optional>
VAPID_PRIVATE_KEY=<optional>
```

### Running in Development

**Backend** (http://localhost:8080):
```bash
cd backend
mvn spring-boot:run
```
Schema and seed data auto-apply on startup.

**Frontend** (http://localhost:4200 with proxy to 8080):
```bash
cd frontend
npm install
npm start
```

### Building for Production

```bash
# 1. Build Angular
cd frontend
npm run build
# Output: frontend/dist/frontend/browser/

# 2. Copy to Spring Boot static resources
cp -r frontend/dist/frontend/browser/* backend/src/main/resources/static/

# 3. Build Spring Boot JAR (includes static frontend)
cd backend
mvn package -DskipTests

# 4. Run
java -jar target/expense-tracker-*.jar
# App available at http://localhost:8080
```

### Database

The schema creates all tables automatically. To reset to a clean state:
```sql
DROP DATABASE expensetracker;
CREATE DATABASE expensetracker;
-- Then restart the Spring Boot app
```

### Push Notifications Setup

Push notifications only work in production (Service Worker requires HTTPS or localhost). To generate VAPID keys:

```bash
npx web-push generate-vapid-keys
```

Set the output as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` environment variables before starting the backend.
