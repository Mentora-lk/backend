# Mentora Backend

A Node.js Express backend for the Mentora tutoring platform.

## Installation

```bash
npm install
```

## Configuration

Update `.env` file with your PostgreSQL credentials:

```
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=password
DB_NAME=mentora
```

## Running the Server

### Development mode (with auto-reload)
```bash
npm run dev
```

### Production mode
```bash
npm start
```

The server will run on `http://localhost:5000`

## API Endpoints

- `GET /api/health` - Health check
- `POST /api/auth/register/student` and `POST /api/auth/register/tutor` - Register user
- `POST /api/auth/login` - Login user
- `GET /api/users` - Get all users
- `GET /api/tutors` - Get all tutors
- `GET /api/courses` - Get all courses
- `GET /api/payments` - Get all payments
- `GET /api/admin/dashboard` - Admin dashboard

## Folder Structure

```
src/
├── config/        # Environment, PostgreSQL pool, and payment gateway settings
├── constants/     # Shared application values
├── controllers/   # Read HTTP inputs and send responses
├── jobs/          # Schedule background work
├── middleware/    # Authentication, role checks, and HTTP error handling
├── repositories/  # Parameterized PostgreSQL queries and transaction access
├── routes/        # Register URLs, methods, and middleware
├── services/      # Business rules, workflows, and integrations
├── utils/         # Shared helpers and email templates
├── validators/    # Input checks called at the appropriate point in each workflow
├── app.js         # Express application and route mounts
├── server.js      # HTTP server and startup
└── socket.js      # Socket.IO authentication, presence, and room events
```

Routes pass requests through authentication and upload middleware to controllers, which pass inputs to services. Services coordinate validators, repositories, email, uploads, and Socket.IO. The endpoint middleware translates expected application errors into the existing HTTP response shapes. Unexpected errors reach the Express error middleware. PayHere workflows keep their transaction and row-lock coordination through the payment repository.

### Refactor map

| Previous file or files | Current location of extracted logic |
| --- | --- |
| `controllers/{admin,adminAuth,course,enrollment,message,notification,payment,student,studentCommunity,tutor,tutorCommunity,user}Controller.js` | Matching `services/*Service.js` and `repositories/*Repository.js`. Controllers remain at the same paths. Input validation is in the corresponding `validators/*Validator.js` where used. |
| `controllers/authController.js`, `models/userModel.js`, `models/emailVerificationModel.js` | `services/authService.js`, `validators/authValidator.js`, `repositories/userRepository.js`, and `repositories/emailVerificationRepository.js`. Google auth also uses the user repository. |
| `controllers/courseController.js` schedule serialization | `utils/courseSchedule.js`, shared by the course and payment services. |
| `controllers/notificationController.js` shared notification creation | `services/notificationService.js` and `repositories/notificationRepository.js`. |
| `services/recommendationService.js` course lookup | `repositories/recommendationRepository.js`. Recommendation scoring remains in the existing service. |
| `jobs/weeklyReminderJob.js` delivery and recipient lookup | `services/weeklyReminderService.js` and `repositories/weeklyReminderRepository.js`. The job registers the cron schedule. |
| `app.js` system handlers and error handler, `routes/adminRoutes.js` token check | `controllers/systemController.js`, `services/systemService.js`, `repositories/systemRepository.js`, `middleware/errorMiddleware.js`, and `middleware/authMiddleware.js`. |

`GET /api/db-status` and `GET /api/debug/check-user/:email` still resolve to the generic 404 because the fallback runs first. The application and standalone database scripts share the existing PostgreSQL configuration.

## Tests

Run `npm test -- --runInBand` for the Jest suite or `npm run test:coverage -- --runInBand` for coverage. The project has no configured lint command.

## Test Credentials

Use these credentials to test the application:

### Tutor Account
- **Email:** `janaka.abeywickrama@gmail.com`
- **Password:** `Janaka@123`
- **Name:** Janaka Abeywickrama
- **Test Classes:** Vector Matrix and Integration, Physics Fundamentals, Chemistry Basics

### Student Account
- **Email:** `testboy@gmail.com`
- **Password:** `testboy@123`
- **Name:** Test boy
- **School:** Test High School
- **Grade:** A/L

## Database

PostgreSQL is configured by default. Update the `.env` file with your database credentials.
