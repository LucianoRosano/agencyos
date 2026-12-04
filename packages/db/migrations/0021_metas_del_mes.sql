CREATE TABLE "month_goal" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"month" text NOT NULL,
	"cash_ars" numeric(14, 2),
	"cash_usd" numeric(14, 2),
	"new_clients" integer,
	"delivered_projects" integer,
	CONSTRAINT "month_goal_month" CHECK ("month_goal"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "month_goal_values" CHECK (coalesce("month_goal"."cash_ars", 0) >= 0 and coalesce("month_goal"."cash_usd", 0) >= 0 and coalesce("month_goal"."new_clients", 0) >= 0 and coalesce("month_goal"."delivered_projects", 0) >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "month_goal_ws_month" ON "month_goal" USING btree ("workspace_id","month");