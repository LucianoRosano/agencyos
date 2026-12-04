CREATE TABLE "budget" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"ledger_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"alerted_key" text,
	CONSTRAINT "budget_amount_pos" CHECK ("budget"."amount" > 0),
	CONSTRAINT "budget_currency" CHECK ("budget"."currency" in ('ARS','USD'))
);
--> statement-breakpoint
CREATE TABLE "habit" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"area" text DEFAULT 'health' NOT NULL,
	"kind" text DEFAULT 'check' NOT NULL,
	"target" numeric(12, 2),
	"unit" text,
	"schedule" text DEFAULT 'daily' NOT NULL,
	"days" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"times_per_week" integer,
	"moment" text DEFAULT 'any' NOT NULL,
	"why" text,
	"goal_id" uuid,
	"start_date" date NOT NULL,
	"paused_at" timestamp with time zone,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "habit_area" CHECK ("habit"."area" in ('health','mind','money','work','relationships','learning','home','fun')),
	CONSTRAINT "habit_kind" CHECK ("habit"."kind" in ('check','count')),
	CONSTRAINT "habit_schedule" CHECK ("habit"."schedule" in ('daily','days','weekly')),
	CONSTRAINT "habit_moment" CHECK ("habit"."moment" in ('morning','afternoon','evening','any'))
);
--> statement-breakpoint
CREATE TABLE "habit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"habit_id" uuid NOT NULL,
	"day" date NOT NULL,
	"value" numeric(12, 2) DEFAULT '1' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "life_check" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"month" text NOT NULL,
	"scores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "life_goal" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"area" text DEFAULT 'health' NOT NULL,
	"why" text,
	"horizon" text DEFAULT 'year' NOT NULL,
	"due_date" date,
	"status" text DEFAULT 'active' NOT NULL,
	"unit" text,
	"start_value" numeric(12, 2),
	"target_value" numeric(12, 2),
	"current_value" numeric(12, 2),
	"history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"review_on" date,
	"done_at" timestamp with time zone,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "life_goal_area" CHECK ("life_goal"."area" in ('health','mind','money','work','relationships','learning','home','fun')),
	CONSTRAINT "life_goal_horizon" CHECK ("life_goal"."horizon" in ('quarter','year','long')),
	CONSTRAINT "life_goal_status" CHECK ("life_goal"."status" in ('active','done','dropped'))
);
--> statement-breakpoint
CREATE TABLE "person" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"relation" text DEFAULT 'friend' NOT NULL,
	"birth_day" integer,
	"birth_month" integer,
	"birth_year" integer,
	"contact_every_days" integer,
	"last_contact_on" date,
	"phone" text,
	"email" text,
	"gift_ideas" text,
	"notes_md" text,
	CONSTRAINT "person_relation" CHECK ("person"."relation" in ('family','partner','friend','work','other')),
	CONSTRAINT "person_birth" CHECK (("person"."birth_day" is null and "person"."birth_month" is null) or ("person"."birth_day" between 1 and 31 and "person"."birth_month" between 1 and 12))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "budget_category" ON "budget" USING btree ("workspace_id","category_id","currency") WHERE "budget"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "habit_ws" ON "habit" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "habit_log_day" ON "habit_log" USING btree ("habit_id","day");--> statement-breakpoint
CREATE INDEX "habit_log_ws_day" ON "habit_log" USING btree ("workspace_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "life_check_month" ON "life_check" USING btree ("workspace_id","month") WHERE "life_check"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "life_goal_ws" ON "life_goal" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "person_ws" ON "person" USING btree ("workspace_id");