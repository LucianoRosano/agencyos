CREATE TABLE "life_balance_month" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"month" text NOT NULL,
	"score" integer,
	"dims" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_fact" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"key" text,
	"statement" text NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"domain" text DEFAULT 'plan' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"confidence" integer DEFAULT 100 NOT NULL,
	"status" text DEFAULT 'suggested' NOT NULL,
	"evidence" text,
	"observed_on" date NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "profile_fact_status" CHECK ("profile_fact"."status" in ('suggested','validated','rejected')),
	CONSTRAINT "profile_fact_source" CHECK ("profile_fact"."source" in ('manual','derived')),
	CONSTRAINT "profile_fact_confidence" CHECK ("profile_fact"."confidence" between 0 and 100)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "life_balance_month_ws" ON "life_balance_month" USING btree ("workspace_id","month");--> statement-breakpoint
CREATE INDEX "profile_fact_ws" ON "profile_fact" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "profile_fact_key" ON "profile_fact" USING btree ("workspace_id","key");