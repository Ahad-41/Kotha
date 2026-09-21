-- CreateTable
CREATE TABLE "live_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "model_id" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "avg_latency_ms" INTEGER,
    "avg_rtf" DECIMAL(6,3),
    "dropped_frames" INTEGER NOT NULL DEFAULT 0,
    "audio_id" UUID,

    CONSTRAINT "live_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "live_sessions_user_id_started_at_idx" ON "live_sessions"("user_id", "started_at" DESC);

-- AddForeignKey
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_audio_id_fkey" FOREIGN KEY ("audio_id") REFERENCES "audio_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
