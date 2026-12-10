CREATE TYPE "public"."approval_source" AS ENUM('agent', 'autopilot');--> statement-breakpoint
ALTER TABLE "triage_results" ADD COLUMN "approved_by" "approval_source";--> statement-breakpoint
ALTER TABLE "triage_results" ADD COLUMN "approved_at" timestamp with time zone;