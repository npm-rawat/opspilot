ALTER TABLE "tickets" ADD COLUMN "number" integer;--> statement-breakpoint
-- Existing tickets are numbered oldest first.
UPDATE "tickets" SET "number" = "ordered"."number" FROM (SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS "number" FROM "tickets") AS "ordered" WHERE "tickets"."id" = "ordered"."id";--> statement-breakpoint
ALTER TABLE "tickets" ALTER COLUMN "number" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ALTER COLUMN "number" ADD GENERATED ALWAYS AS IDENTITY (sequence name "tickets_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);--> statement-breakpoint
SELECT setval('tickets_number_seq', (SELECT COALESCE(max("number"), 0) + 1 FROM "tickets"), false);--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_number_unique" UNIQUE("number");
