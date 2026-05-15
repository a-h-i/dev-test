-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RequestCategory" AS ENUM ('BUG', 'FEATURE', 'QUESTION', 'OTHER');

-- CreateEnum
CREATE TYPE "StatusEventSource" AS ENUM ('linear_webhook', 'manual', 'system');

-- CreateTable
CREATE TABLE "Request" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "RequestCategory" NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "linearIssueId" TEXT,
    "linearIdentifier" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatusEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "fromStatus" "RequestStatus",
    "toStatus" "RequestStatus" NOT NULL,
    "source" "StatusEventSource" NOT NULL,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgLinearConfig" (
    "orgId" TEXT NOT NULL,
    "linearApiKey" TEXT NOT NULL,
    "linearTeamId" TEXT NOT NULL,
    "linearWebhookSecret" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgLinearConfig_pkey" PRIMARY KEY ("orgId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Request_linearIssueId_key" ON "Request"("linearIssueId");

-- CreateIndex
CREATE INDEX "Request_orgId_createdAt_idx" ON "Request"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "Request_orgId_status_idx" ON "Request"("orgId", "status");

-- CreateIndex
CREATE INDEX "Request_linearIssueId_idx" ON "Request"("linearIssueId");

-- CreateIndex
CREATE INDEX "StatusEvent_requestId_createdAt_idx" ON "StatusEvent"("requestId", "createdAt");

-- AddForeignKey
ALTER TABLE "StatusEvent" ADD CONSTRAINT "StatusEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;
