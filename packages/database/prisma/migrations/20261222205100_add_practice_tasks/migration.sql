-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SyncOperation" ADD VALUE 'TASK_CREATE';
ALTER TYPE "SyncOperation" ADD VALUE 'TASK_UPDATE';
ALTER TYPE "SyncOperation" ADD VALUE 'TASK_DELETE';

-- CreateTable
CREATE TABLE "practice_tasks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "user_skill_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "planned_date" DATE,
    "estimated_minutes" INTEGER,
    "completed_at" TIMESTAMPTZ(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "idempotency_key" VARCHAR(128),
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "practice_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "practice_tasks_user_id_deleted_at_status_planned_date_idx" ON "practice_tasks"("user_id", "deleted_at", "status", "planned_date");

-- CreateIndex
CREATE INDEX "practice_tasks_user_id_updated_at_idx" ON "practice_tasks"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "practice_tasks_user_skill_id_idx" ON "practice_tasks"("user_skill_id");

-- CreateIndex
CREATE UNIQUE INDEX "practice_tasks_user_id_idempotency_key_key" ON "practice_tasks"("user_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "practice_tasks" ADD CONSTRAINT "practice_tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_tasks" ADD CONSTRAINT "practice_tasks_user_skill_id_fkey" FOREIGN KEY ("user_skill_id") REFERENCES "user_skills"("id") ON DELETE SET NULL ON UPDATE CASCADE;
