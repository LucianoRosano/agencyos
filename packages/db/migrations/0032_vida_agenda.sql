CREATE TABLE "day_plan" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"day" date NOT NULL,
	"intention" text,
	"priorities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"blocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dismissed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"energy" integer,
	"rating" integer,
	"closing_note" text,
	"closed_at" timestamp with time zone,
	CONSTRAINT "day_plan_energy" CHECK ("day_plan"."energy" is null or "day_plan"."energy" between 1 and 5),
	CONSTRAINT "day_plan_rating" CHECK ("day_plan"."rating" is null or "day_plan"."rating" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "life_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"day" date NOT NULL,
	"start_time" text,
	"end_time" text,
	"kind" text DEFAULT 'personal' NOT NULL,
	"location" text,
	"notes" text,
	"repeat" text DEFAULT 'none' NOT NULL,
	"repeat_until" date,
	CONSTRAINT "life_event_kind" CHECK ("life_event"."kind" in ('personal','family','health','study','leisure','work','errand')),
	CONSTRAINT "life_event_repeat" CHECK ("life_event"."repeat" in ('none','weekly','biweekly','monthly')),
	CONSTRAINT "life_event_time" CHECK (("life_event"."start_time" is null and "life_event"."end_time" is null) or ("life_event"."start_time" ~ '^[0-2][0-9]:[0-5][0-9]$' and ("life_event"."end_time" is null or ("life_event"."end_time" ~ '^[0-2][0-9]:[0-5][0-9]$' and "life_event"."end_time" > "life_event"."start_time"))))
);
--> statement-breakpoint
CREATE TABLE "week_plan" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"week" text NOT NULL,
	"focus" text,
	"big_three" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rest_days" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"review" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "task" ADD COLUMN "postpone_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "day_plan_day" ON "day_plan" USING btree ("workspace_id","day") WHERE "day_plan"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "life_event_ws_day" ON "life_event" USING btree ("workspace_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "week_plan_week" ON "week_plan" USING btree ("workspace_id","week") WHERE "week_plan"."deleted_at" is null;