# Recall

Link to the site
https://d2ndj4t5i4ci54.cloudfront.net/

A real-time classroom whiteboard. A teacher (the host) opens a room, imports a PDF or image (or starts with blank pages), and writes or draws over it. Students join with the room ID or an invite link and see every stroke live. They follow the teacher's view by default, can pan and zoom on their own, and can snap back to the teacher at any time. The host can give individual students permission to draw.

## Features

- Live drawing: pencil, rectangle, circle and eraser, with colour and stroke width
- Shared undo, redo and clear
- Follow the host's view, look around freely, then snap back
- Import PDFs (one page per PDF page) and PNG, JPEG or WebP images. For PowerPoint, Keynote or Google Slides, use **Save as PDF** first
- Add and remove pages
- Host controls: lock the room, remove people, choose who can draw
- Export the whole board, including imported pages, as a PDF
- Invite links (`?room=<id>`), and automatic rejoin after a connection drop

## Project layout

```
apps/
  web/        React + Vite + Konva front end (TypeScript)
  server/     Express + socket.io server (TypeScript)
packages/
  shared/     Types, socket event contracts and layout helpers used by both apps
infra/        AWS CDK app: CloudFront, S3, EC2, ECR
.github/      CI (typecheck, lint, test, build) and deploy to AWS
```

## Local development

Requires Node 22 or later.

```bash
npm install
npm run dev
```

Open http://localhost:5173. Vite proxies `/socket.io`, `/api` and `/files` to the server on port 8080. In this mode, uploads are stored in `apps/server/uploads`.

Other commands, run from the repository root:

| Command | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript checks for every package |
| `npm run lint` | ESLint |
| `npm test` | Server unit tests (Vitest) |
| `npm run build` | Production builds of the server and the web app |

### Production-like run with Docker

```bash
docker compose up --build
```

Open http://localhost:8080. nginx serves the built app and routes `/api`, `/socket.io` and `/files` to the server container, the same way CloudFront does in AWS.

### Server environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `SERVER_PORT` | `8080` | HTTP and socket.io port |
| `STORAGE` | `local` | `local` (disk, served at `/files`) or `s3` (presigned uploads) |
| `UPLOAD_DIR` | `./uploads` | Where local uploads are saved |
| `S3_BUCKET` / `AWS_REGION` | (none) | Required when `STORAGE=s3` |
| `CORS_ORIGIN` | empty | Comma-separated origins. Only needed if the web app is served from a different origin |

## Security and limits

Anyone can open a room, so the server limits what one person, network or room can use. Rates and quotas are in `apps/server/src/security/limits.ts`; board and file sizes are in `packages/shared/src/constants.ts`.

- **Host role:** each tab has a private session key. A host who drops out has 60 seconds to return before someone else takes over. Rooms are in memory, so after a server restart the first person to reconnect becomes host.
- **Lock and remove:** removing someone blocks their session key, but a new tab gets a new key. Lock the room as well to keep them out.
- **Rate limits:** tight per connection, loose per IP, because a whole school often shares one address. The IP is the last `X-Forwarded-For` entry, so the server must sit behind exactly one proxy.
- **Memory:** each board and the whole server have a cap on stored coordinates. Clearing the board can be undone, but steps before the clear can't.
- **Uploads:** 20 MB per file, 30 files and 300 MB per room, plus allowances per IP (1 GB) and for the whole site (2 GB) that refill over 24 hours and reset when the server restarts. The file type is part of the signed S3 link. Files aren't scanned for malware.

## Deploying to AWS

```
Browser ── HTTPS ──► CloudFront ─┬─ /*                    → S3 (web app)
                                 ├─ /files/*              → S3 (uploads, deleted after 30 days)
                                 └─ /api/*, /socket.io/*  → EC2 t3.micro running the server in Docker
GitHub Actions ── build image ──► ECR ── SSM "deploy.sh <sha>" ──► EC2 pulls and restarts
```

- The EC2 port 80 accepts traffic only from CloudFront. There's no SSH port; use Session Manager in the AWS console instead.
- Browsers upload files straight to S3 with short-lived presigned URLs.
- GitHub Actions signs in to AWS with OIDC, so no AWS keys are stored in GitHub.

### One-time setup

1. Install the [AWS CLI](https://aws.amazon.com/cli/) and sign in (`aws configure sso` or `aws configure`).
2. Bootstrap CDK once per account and region:
   ```bash
   npx -w @recall/infra cdk bootstrap
   ```
3. Deploy the stack. `githubSubPrefix` creates the deploy role, and `budgetEmail` adds a $1/month cost alert. For `githubSubPrefix`, copy the `sub_claim_prefix` value from `https://api.github.com/repos/<owner>/<repo>/actions/oidc/customization/sub` (it looks like `repo:owner@123/repo@456`):
   ```bash
   npx -w @recall/infra cdk deploy -c "githubSubPrefix=<sub_claim_prefix>" -c budgetEmail=<you@example.com>
   ```
   If your account already has a GitHub OIDC provider, also pass `-c githubOidcProviderArn=<arn>`.
4. In GitHub, open **Settings → Secrets and variables → Actions → Variables** and add these variables from the stack outputs:

   | Variable | Stack output |
   | --- | --- |
   | `AWS_REGION` | `AwsRegion` |
   | `AWS_DEPLOY_ROLE_ARN` | `DeployRoleArn` |
   | `ECR_REPOSITORY_URI` | `EcrRepositoryUri` |
   | `INSTANCE_ID` | `InstanceId` |
   | `WEB_BUCKET` | `WebBucketName` |
   | `DISTRIBUTION_ID` | `DistributionId` |

5. Push to `main`. The workflow builds and pushes the server image, restarts the container on EC2, uploads the web app and invalidates CloudFront. The site is at the `Url` output (`https://xxxx.cloudfront.net`).

To roll back, re-run an older successful deploy workflow run. Every image is tagged with its commit SHA, and ECR keeps the last 5.

### Cost notes

- **EC2 t3.micro, 20 GB EBS and the public IPv4 address:** covered by the AWS Free Tier or free-plan credits. Accounts created after 15 July 2025 get a credit-based free plan instead of the older 12-month offer. Without free-tier coverage, expect roughly $8–12 per month, of which about $3.60 is the IPv4 address.
- **CloudFront, S3, ECR (5 images) and SSM:** pennies or free at classroom scale.
- **No NAT gateway or load balancer:** these are the usual sources of surprise bills.
- To delete everything: `npx -w @recall/infra cdk destroy`.

## Limitations

- Rooms live in server memory. A deploy or restart clears every board. Persisting rooms to DynamoDB is the planned next step.
- `.pptx` and other slideshow formats aren't converted on the server. Export them to PDF first.

Built for the LCS Hackathon with React, Konva, socket.io, Tailwind CSS and lucide-react.
