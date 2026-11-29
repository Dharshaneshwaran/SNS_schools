# SNS Academy ERP

Modern administration portal supporting smart management features for parents and educators.

---

## 🚀 Execution Instructions

Launch individual architecture segments independently.

### Prerequisites
- Node.js 24.14.1+ 
- npm 10.8.0+
- PostgreSQL or compatible database
- Firebase project credentials

### Web Server (Client)
```bash
cd frontend
npm install
npm run dev

# Access at http://localhost:3001
```

### API Endpoints (Server)
```bash
cd backend
npm install
npm run build          # Build for production
npm run start:prod     # Run production build
# OR for development:
npm run start:dev      # Runs with hot-reload
```

## 🌐 Deployment to Render

### Prerequisites
1. Push code to GitHub
2. Create Render account
3. Prepare environment variables

### Environment Variables
Add these in Render Dashboard → Environment:
```
NODE_ENV=production
NODE_OPTIONS=--max-old-space-size=2048
DATABASE_URL=postgresql://user:password@host/dbname
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_PRIVATE_KEY=your_private_key (use literal \n for newlines)
FIREBASE_CLIENT_EMAIL=your_email@project.iam.gserviceaccount.com
JWT_SECRET=your_jwt_secret_here
```

### Deploy
```bash
# Option 1: Use render.yaml
git push origin main
# Render will auto-deploy using render.yaml configuration

# Option 2: Manual via Dashboard
# Select GitHub repo → render.yaml will be detected automatically
```

### Troubleshooting Deployment

If you get "JavaScript heap out of memory" error:
1. Check environment variables include `NODE_OPTIONS=--max-old-space-size=2048`
2. Ensure `npm ci` is used (not `npm install`) in build command
3. For large instances, increase to `--max-old-space-size=4096`

See [DEPLOYMENT_FIXES.md](./DEPLOYMENT_FIXES.md) for detailed error solutions.

---

## 👥 Demo Credentials

Sign in at `/login`. Choose **Staff** for teachers and the school office, or **Parent**. There is no separate Admin button: type the admin email or just `admin` and the admin dashboard opens. Staff may type a short username (`admin`, `teacher`, `roshini`) in place of `name@sns-erp.local`.


All test configurations leverage the shared core password: `ChangeMe123!`

| Role Scope | Targeted Email Account |
|---|---|
| **Superadmin** | `superadmin@sns-erp.local` |
| **Admin** | `admin@sns-erp.local` |
| **Leader** | `leader@sns-erp.local` |
| **Teacher** | `teacher@sns-erp.local` |
| **Parent** | `1234567890` |

---

## 📋 Local Testing

Before deploying to production, test locally:

```bash
# Test build script exactly as Render will run it
bash deploy.sh

# This will:
# - Clean install dependencies
# - Generate Prisma client
# - Build TypeScript
# - Verify artifacts
```

---

## 🔧 Development

### Backend Scripts
- `npm run build` - Build for production
- `npm run start:dev` - Development mode with hot-reload
- `npm run start:debug` - Debug mode
- `npm run test` - Run tests
- `npm run lint` - Run ESLint
- `npm run format` - Format code

### Frontend Scripts
- `npm run dev` - Development server
- `npm run build` - Production build
- `npm run start` - Start production server
- `npm run lint` - Run ESLint

---

## 📝 Architecture

- **Backend**: NestJS + Prisma + PostgreSQL
- **Frontend**: Next.js + React + Tailwind CSS
- **Mobile**: Flutter (native iOS/Android)
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: Firebase Admin SDK + JWT
- **Notifications**: Firebase Cloud Messaging

### test 
    the file test file
    the #2 the phase testing

## SNS Academy data setup

The ERP is configured for SNS Academy, Coimbatore (CBSE, Pre-KG to Grade XII). Run these once on a fresh database, in order, from `backend/`:

```bash
npx prisma db push          # tables, including exam schemes and activities
npm run seed:academics      # wings, classes, sections, subjects, exam types, grading
npm run seed:school         # school identity, exam mark schemes, clubs and sports
```

**Timetable (optional, needs the school's PDFs).** Put the class and teacher timetable PDFs in `.school-data/` (this folder is git-ignored because it holds staff names), then:

```bash
python backend/prisma/import/parse-timetables.py .school-data/class-tt.pdf .school-data/teacher-tt.pdf .school-data/timetable.json
cd backend
npm run seed:timetable              # dry run, prints the plan
npm run seed:timetable -- --apply   # writes it
```

The importer creates a teacher account for each name in the teacher timetable and writes their temporary passwords to `.school-data/teacher-credentials.csv`. Teachers are matched to periods by joining the two PDFs, so check the result with the staff. A teacher header that names a class ("Ms.Roshini 1A") makes her that section's class teacher, and her subject-written grid is read as her periods. A period nobody claims goes to the one teacher who takes every other period of that subject for that section, when she is free. Periods with no match are shown as "No teacher yet" in Timetable > Edit. Rows it replaces are backed up to `.school-data/timetable-backup-*.json`.

What follows the school's own formats:

| Area | Where |
|---|---|
| Report card (theory + internal, grade scale, signatures) | Results > Generate Report Cards |
| Marks entry limits (80+20, Grade XI tests 40+10, Computer Science 70+30) | `ExamScheme` table, `seed:school` |
| Daily Summary Report sheet | Attendance > Daily Report (and Excel download) |
| 8-period timetable with lunch break | Timetable |
| Sports, clubs and co-scholastic activities | Clubs & Activities |

**Smoke test.** With the backend running, `node backend/scripts/smoke-test.js` enrols a test student, walks the main features as admin, teacher and student (about 100 checks) and deletes everything it created.

**Chat.** Conversations are created automatically: All Teachers, one private line per teacher with the office, and one per class (the class teacher and the office write, pupils read). Set each section's class teacher in Academic Structure > Classes. Attachments are limited to 2 MB and stored in `backend/uploads` until S3 is connected: set `STORAGE_DRIVER=s3` and implement `saveToS3` in `backend/src/storage/storage.service.ts` with the bucket details.
