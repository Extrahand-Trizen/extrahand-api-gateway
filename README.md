# ExtraHand API Gateway

The gateway is the HTTP entry point for ExtraHand web and mobile clients. It verifies identity, resolves profile IDs, routes requests to backend services and returns their results. It runs on Node.js, Express and TypeScript with ES modules.

**Local API** `http://localhost:4000/api/v1` · **Container port** `5000` · **Health** `GET /health`

[Quick start](#quick-start) · [Architecture](#architecture) · [Authentication](#authentication) · [Routes](#routes) · [Request examples](#request-examples) · [Configuration](#configuration) · [Testing and deployment](#testing-and-deployment) · [Troubleshooting](#troubleshooting)

## Quick start

Use **Node.js 20.19+** and npm. The service manifest declares Node 18+, but the installed Mongoose 9 dependency requires 20.19+. Run the following from `extrahand-api-gateway` in PowerShell.

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Compare `.env` with the required settings below. These are example local addresses. Match them to your running services. Replace the placeholders with development credentials from the corresponding services and Firebase project.

```dotenv
NODE_ENV=development
PORT=4000
CORS_ORIGIN=http://localhost:3000
USER_SERVICE_URL=http://localhost:4001
TASK_SERVICE_URL=http://localhost:4002
PAYMENT_SERVICE_URL=http://localhost:4003
VERIFICATION_SERVICE_URL=http://localhost:4004
NOTIFICATION_SERVICE_URL=http://localhost:4005
CHAT_SERVICE_URL=http://localhost:4006
SERVICE_AUTH_TOKEN=<shared-backend-token>
ACCESS_TOKEN_SECRET=<user-service-signing-secret-at-least-32-characters>
FIREBASE_PROJECT_ID=<development-project-id>
FIREBASE_CLIENT_EMAIL=<service-account-email>
FIREBASE_PRIVATE_KEY="<service-account-private-key>"
```

Run `npm run dev` to start the gateway with file watching. In a second terminal, verify the listening port and process status.

```powershell
$base = 'http://localhost:4000/api/v1'
Invoke-RestMethod "$base/health" | Select-Object status, service, version, uptime
```

Expect `status` to be `ok` and `service` to be `api-gateway`. Both `/health` and `/api/v1/health` report configured service addresses without contacting them. Check the relevant backend separately when testing a feature. Gateway startup does not require a MongoDB connection.

## Architecture

```mermaid
flowchart LR
    Client[Web or mobile client] --> HTTP[Express middleware]
    HTTP --> Router[Route and authentication]
    Router --> Controller[Controller or proxy handler]
    Router -->|Token verification| Auth[Backend JWT or Firebase Admin]
    Router -->|Profile lookup on cache miss| User[User Service]
    Controller -->|Accounts and sessions| User
    Controller -->|Tasks, reviews and bookings| Task[Task Service]
    Controller -->|Checkout| Pay[Payment Service]
    Pay -->|Coupon validation| Coupon[Coupon Service]
    Controller -->|Offers and coupon administration| Coupon
    Controller --> Chat[Chat Service]
    Controller --> Verify[Verification Service]
    Controller --> Notify[Notification Service]
    Controller --> Admin[Admin Service]
    Controller --> QC[Quick Commerce Service]
```

| Layer | What happens |
| --- | --- |
| [Startup](src/server.ts) | Validate the environment, initialize Firebase Admin and listen on `0.0.0.0`. |
| [HTTP middleware](src/app.ts) | Trust one proxy hop, apply Helmet and CORS, compress responses, parse JSON and URL-encoded bodies up to 10 MB, sanitize input and log requests. Multipart routes have separate handlers. |
| [Request logging](src/middleware/logging.ts) | Generate a request ID and expose it as `X-Request-Id` for troubleshooting. |
| [Routers](src/routes/) and [controllers](src/controllers/) | Match method and path, enforce route-specific checks, translate inputs and forward responses. Some routers proxy requests directly. |
| [Service clients](src/services/) | Shared [BaseService](src/services/baseService.ts) uses Axios with a 10-second default timeout unless overridden. Clients add backend credentials and verified user context as needed. |
| [Error handling](src/utils/errorHandler.ts) | Map recognized connectivity failures to 503 and preserve downstream status codes where available. The [Express error handler](src/middleware/errorHandler.ts) handles unhandled failures. |

## Authentication

1. For protected user routes, send `Authorization: Bearer <access-token>` or the access cookie (default `accessToken`). Browser clients using cookies should include credentials and use an origin allowed by `CORS_ORIGIN`.
2. [Token verification](src/lib/tokenVerifier.ts) tries a backend access token first, then Firebase ID token verification when available. The signing secret, issuer and audience should match User Service.
3. [Authentication middleware](src/middleware/auth.ts) resolves the profile ID from the JWT `pid` claim, then the [in-process cache](src/lib/profileIdCache.ts) (60 seconds, up to 10,000 entries), then User Service.
4. Downstream clients can send `X-Service-Auth`, `X-Service-Name: api-gateway`, the bearer token and verified `X-User-Id`, `X-Profile-Id` and `X-Session-Id` when available. Keep the shared token server-side. A caller-supplied user ID cannot establish identity.
5. Use `POST /api/v1/sessions/refresh` with the refresh cookie or a JSON `refreshToken`. Use `POST /api/v1/sessions/logout` to end a session. See [SessionController](src/controllers/SessionController.ts) and [cookie settings](src/utils/cookies.ts).

> **Admin authorization needs production review.** [Admin middleware](src/middleware/adminAuth.ts) verifies a backend bearer token and assigns `super_admin` without fetching the user's role. Enforce an authoritative role check before relying on these routes for privileged operations. The parent `/admin` router runs before `/admin/coupons`, which also applies user authentication.

## Routes

All prefixes below are relative to `/api/v1`. Each link opens the router with its methods, parameters and middleware. Check [app.ts](src/app.ts) for authentication applied to an entire prefix.

| Area | Mounted routers |
| --- | --- |
| Identity | [/auth](src/routes/auth.ts), [/sessions](src/routes/sessions.ts), [/profiles](src/routes/profiles.ts), [/user](src/routes/user.ts), [/verification](src/routes/verification.ts) |
| Account settings | [/business](src/routes/business.ts), [/privacy](src/routes/privacy.ts), [/notification-preferences](src/routes/notificationPreferences.ts) |
| Discovery | [/locations](src/routes/locations.ts), [/app-branding](src/routes/appBranding.ts), [/catalog](src/routes/catalog.ts) |
| Tasks and reviews | [/tasks](src/routes/tasks.ts), [/applications](src/routes/applications.ts), [/reviews](src/routes/reviews.ts), [/uploads](src/routes/uploads.ts) |
| Booking | [/bookings](src/routes/bookings.ts), [/book-services/assistant](src/routes/bookServicesAssistant.ts), [/book-now](src/routes/bookNow.ts) |
| Messaging and support | [/chats](src/routes/chats.ts), [/notifications](src/routes/notifications.ts), [/inquiries](src/routes/inquiries.ts), [/support-tickets](src/routes/supportTickets.ts) |
| Payments | [/payment](src/routes/payment.ts), [/escrow](src/routes/escrow.ts), [/refunds](src/routes/refunds.ts), [/payouts](src/routes/payouts.ts), [/earnings](src/routes/earnings.ts), [/transactions](src/routes/transactions.ts) |
| Administration | [/admin](src/routes/admin.ts), [/admin/coupons](src/routes/adminCoupons.ts) |
| Quick commerce | [/qc/partner](src/routes/quickCommercePartner.ts), [/qc](src/routes/quickCommerce.ts) |

### Common endpoints

| Method | Path | Purpose and access |
| --- | --- | --- |
| POST | `/auth/check-phone`, `/auth/otp/complete` | Start account discovery or complete OTP sign-in through User Service. |
| GET, PUT | `/profiles/me` | Read or update the signed-in user's profile. |
| GET | `/tasks`, `/catalog/categories`, `/catalog/home-coupon-offers` | Browse with optional authentication. |
| GET | `/bookings/mine`, `/chats`, `/chats/:chatId/messages` | Read the signed-in user's bookings or conversations. |
| POST | `/chats/:chatId/messages`, `/chats/:chatId/read` | Send a message or mark a chat read. Requires authentication. |
| GET | `/fees/structure` | Public fee structure. The separate `/payment/fees/structure` route inherits payment authentication. |
| GET | `/payment/razorpay-key`, `/payment/order-status/:orderId` | Authenticated checkout settings and order status. |
| POST | `/payment/coupons/eligible`, `/payment/coupons/validate` | List or validate coupons through Payment Service for the authenticated user. |
| POST | `/payment/create-order`, `/payment/verify-payment` | Create and verify payments. Requires authentication. |
| POST, DELETE | `/notifications/token` | Register or remove a device token for the signed-in user. |
| GET, POST | `/admin/coupons` | List or create coupons. See the admin authorization note above. |
| POST | `/admin/bulk-upload` | Admin import using multipart field `file`. |

The Maps script endpoint is mounted separately at `GET /api/maps/script`, outside the versioned prefix.

## Request examples

Use the PowerShell `$base` variable from the quick start. For authenticated requests, set `EXTRAHAND_ACCESS_TOKEN` in your terminal to a valid development access token. This variable is only for these examples.

```powershell
# Browse offers directly through the gateway's Coupon Service client
Invoke-RestMethod "$base/catalog/home-coupon-offers?city=Pune&pinCode=411001"

# Read the current profile and inspect the gateway request ID
$headers = @{ Authorization = "Bearer $env:EXTRAHAND_ACCESS_TOKEN" }
$response = Invoke-WebRequest "$base/profiles/me" -Headers $headers -UseBasicParsing
$response.Headers['X-Request-Id']
$response.Content | ConvertFrom-Json

# Preview a coupon through Payment Service without creating a payment order
$cart = @{
  couponCode = 'FIRST100'
  flowType = 'BOOK_NOW'
  amount = 800
  city = 'Pune'
  pinCode = '411001'
  lineItems = @(
    @{ serviceId = 'cleaning'; lineKey = 'a'; amount = 500 }
    @{ serviceId = 'laundry'; lineKey = 'b'; amount = 300 }
  )
} | ConvertTo-Json -Depth 5
Invoke-RestMethod "$base/payment/coupons/validate" -Method Post -Headers $headers -ContentType 'application/json' -Body $cart
```

The coupon result depends on the backend's campaign rules and the user's history. If home offers work but checkout validation fails, check the gateway's `PAYMENT_SERVICE_URL` and Payment Service's own Coupon Service connection. Compare [CatalogController](src/controllers/CatalogController.ts) with [PaymentController](src/controllers/PaymentController.ts).

### Browser example

This example uses the existing browser session. The backend token stays on the gateway.

```js
async function getMyBookings(gatewayOrigin) {
  const response = await fetch(new URL('/api/v1/bookings/mine', gatewayOrigin), {
    credentials: 'include'
  })
  if (!response.ok) {
    const id = response.headers.get('X-Request-Id')
    throw new Error(`Bookings request failed (HTTP ${response.status}, request ${id})`)
  }
  return response.json()
}
```

## Configuration

The [environment schema](src/config/env.ts) requires all six service URLs shown in the quick start, plus `SERVICE_AUTH_TOKEN`, `ACCESS_TOKEN_SECRET` (32 characters minimum), `CORS_ORIGIN` and the three primary Firebase fields. Use base URLs without `/api/v1`. [Firebase initialization](src/config/firebase.ts) converts literal `\n` sequences to newlines in the private key. Keep secrets and service-account files out of Git.

| Setting | Default or behavior |
| --- | --- |
| `NODE_ENV`, `PORT` | `development`, `4000` unless overridden. |
| `TOKEN_ISSUER`, `TOKEN_AUDIENCE` | `extrahand-user-service`, `extrahand-clients` |
| `CORS_ORIGIN` | Comma-separated exact browser origins including scheme and port. Requests without an Origin header are allowed. |
| `ACCESS_TOKEN_COOKIE_NAME`, `REFRESH_TOKEN_COOKIE_NAME` | `accessToken`, `refreshToken`. See also `COOKIE_DOMAIN`, `COOKIE_SAMESITE` and `FORCE_SECURE_COOKIES`. |
| `COUPON_SERVICE_URL` | Defaults to `http://localhost:4015` for offers and coupon administration. |
| `ADMIN_SERVICE_URL` | [Admin client](src/services/adminService.ts) defaults to `http://localhost:4007`. Confirm this points to the admin backend if running Email Service on the same machine. |
| `QUICK_COMMERCE_SERVICE_URL`, `QCOMMERCE_SERVICE_URL` | Checked in that order, then `http://localhost:4010`. |
| `OLD_BACKEND_URL` | Optional legacy task-image upload backend. |
| `VERIFICATION_SERVICE_TIMEOUT_MS`, `VERIFICATION_SERVICE_OCR_UPLOAD_TIMEOUT_MS` | 30,000 ms for standard verification calls and 120,000 ms for multipart OCR uploads. |
| `FIREBASE_MOBILE_PROJECT_ID`, `FIREBASE_MOBILE_CLIENT_EMAIL`, `FIREBASE_MOBILE_PRIVATE_KEY`, `FIREBASE_MOBILE_SERVICE_ACCOUNT_PATH` | Optional mobile Firebase credentials or service-account path. |
| `GOOGLE_MAPS_API_KEY` | Used by the Maps script endpoint. |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS` | Defaults of 900,000 ms and 100 requests are parsed. The Express app currently mounts no global rate limiter. |

## Testing and deployment

```powershell
npm run type-check
node --import tsx --test src/middleware/auth.test.ts
npm run build
npm start
```

The [authentication tests](src/middleware/auth.test.ts) exercise verified identity, rejection of invalid credentials and forwarding of trusted user and service context. They do not exercise every backend. The build compiles TypeScript into `dist/`. Set `NODE_ENV=production` in the deployment environment before running `npm start`.

### Docker and CapRover

The [Dockerfile](Dockerfile) uses Node 20 Alpine and probes `http://localhost:5000/health`. [CapRover](captain-definition) also uses container port 5000. Use a dedicated runtime environment file with service addresses reachable from inside the container. A container's `localhost` refers to that container.

```powershell
docker build -t extrahand-api-gateway .
docker run --rm --env-file .env.docker -e PORT=5000 -e NODE_ENV=production -p 5000:5000 extrahand-api-gateway
```

The example assumes you created a private `.env.docker` with the required runtime settings. For CapRover, configure these settings in the app environment. Check the reverse proxy target, browser origins and cookie domain. The [image workflow](.github/workflows/build-and-push.yml) builds and pushes on changes to `main`.

### Adding a route

1. Identify the owning service and add its client method under [services](src/services/). Use the existing authentication helpers for forwarded calls.
2. Validate request fields in the controller and decide whether the route needs optional, required or admin authentication.
3. Register the method under [routes](src/routes/) and mount new prefixes in [app.ts](src/app.ts). Place specific paths before overlapping parameter routes.
4. Test allowed and rejected requests, downstream failures and the response contract. Run the type check, tests and build above.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Startup exits | Review Zod field errors, required URLs, Firebase key formatting and port conflicts. |
| Health works but a feature fails | Check the target service address from the gateway's network. Health does not check downstream readiness. |
| Browser CORS or cookie failure | Match the exact origin, include credentials and check cookie domain, SameSite and Secure settings. |
| 400 | Check request fields, types, query parameters and the downstream validation response. |
| 401 or 403 | Check token expiry, signing configuration, session cookies and route permissions. For service calls, verify shared credentials. |
| 404 with `API endpoint not found` | Check the gateway method, mount prefix and router path. Most endpoints require `/api/v1`. |
| 500 | Locate the request ID in gateway logs and inspect the controller and service error. |
| 503 | Check DNS, ports, service availability and timeout settings. |

When reporting a problem, include the method, path, status, timestamp and `X-Request-Id` when available. Remove tokens, cookies, private keys and personal data from shared logs.
