-- CreateEnum
CREATE TYPE "audio_source" AS ENUM ('upload', 'record', 'live', 'chat');

-- CreateEnum
CREATE TYPE "job_status" AS ENUM ('queued', 'processing', 'done', 'failed', 'canceled');

-- CreateTable
CREATE TABLE "audio_files" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT,
    "source" "audio_source" NOT NULL,
    "original_key" TEXT NOT NULL,
    "original_mime" TEXT NOT NULL,
    "original_bytes" BIGINT NOT NULL,
    "input16k_key" TEXT,
    "enhanced_wav_key" TEXT,
    "enhanced_mp3_key" TEXT,
    "duration_sec" DECIMAL(10,3),
    "sha256" CHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "audio_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enhancement_jobs" (
    "id" UUID NOT NULL,
    "audio_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "model_id" TEXT NOT NULL,
    "strength" INTEGER NOT NULL DEFAULT 100,
    "status" "job_status" NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "processing_ms" INTEGER,
    "rtf" DECIMAL(6,3),
    "cache_hit_of" UUID,
    "error_code" TEXT,
    "error_message" TEXT,
    "queued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "enhancement_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audio_files_user_id_created_at_idx" ON "audio_files"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audio_files_sha256_idx" ON "audio_files"("sha256");

-- CreateIndex
CREATE INDEX "enhancement_jobs_audio_id_idx" ON "enhancement_jobs"("audio_id");

-- CreateIndex
CREATE INDEX "enhancement_jobs_user_id_status_idx" ON "enhancement_jobs"("user_id", "status");

-- AddForeignKey
ALTER TABLE "audio_files" ADD CONSTRAINT "audio_files_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enhancement_jobs" ADD CONSTRAINT "enhancement_jobs_audio_id_fkey" FOREIGN KEY ("audio_id") REFERENCES "audio_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enhancement_jobs" ADD CONSTRAINT "enhancement_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enhancement_jobs" ADD CONSTRAINT "enhancement_jobs_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enhancement_jobs" ADD CONSTRAINT "enhancement_jobs_cache_hit_of_fkey" FOREIGN KEY ("cache_hit_of") REFERENCES "enhancement_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
