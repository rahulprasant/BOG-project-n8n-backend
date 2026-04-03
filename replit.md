# Smart Surveillance System

## Overview

A full-stack AI-powered CCTV surveillance web application. Processes uploaded videos to detect actions and threats using mock AI, provides alerts, chat-based search, and history reporting.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **Frontend**: React + Vite (artifacts/smart-surveillance)
- **API framework**: Express 5 (artifacts/api-server)
- **Database**: PostgreSQL + Drizzle ORM (lib/db)
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **File uploads**: multer
- **UI**: shadcn/ui, Tailwind CSS, framer-motion, lucide-react
- **Routing**: wouter (frontend), Express Router (backend)

## Architecture

### Frontend Pages (artifacts/smart-surveillance)
- `/` — Home: Video upload and ingestion
- `/dashboard` — Tactical overview with stats, frame grid, threat matrix, activity feed
- `/search` — Chat-based intelligence search
- `/history` — Master log archive of all detections

### Backend Routes (artifacts/api-server)
- `POST /api/upload` — Upload video (multipart)
- `GET /api/videos` — List uploaded videos
- `POST /api/videos/:id/process` — Trigger async video processing
- `GET /api/frames` — Get processed frames (with detections)
- `GET /api/frames/:id` — Get single frame detail
- `GET /api/detections` — Get all detections history
- `GET /api/alerts` — Get alerts / threats
- `PATCH /api/alerts/:id/resolve` — Resolve an alert
- `GET /api/search?q=` — Keyword search across detections
- `GET /api/stats` — Dashboard summary statistics
- `GET /api/stats/recent-activity` — Recent detection activity

### Database Tables (lib/db)
- `videos` — Uploaded video records with processing status
- `frames` — Extracted frames with AI analysis results
- `detections` — Individual object/person detections per frame
- `alerts` — Threat alerts triggered by medium/high threat detections

### AI Processing (Mock)
- Located in `artifacts/api-server/src/lib/mockAI.ts`
- Extracts frames every 10 seconds
- Generates random but realistic detections (person, action, clothing color)
- Assigns threat levels: low, medium, high
- Uses picsum.photos for demo frame images

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/smart-surveillance run dev` — run frontend locally

## Design

Dark tactical command-center theme. Space Mono font for monospace/data displays. Color-coded threat levels: green (low), amber (medium), red (high). Responsive for mobile and desktop.
