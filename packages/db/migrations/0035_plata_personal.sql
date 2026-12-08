CREATE TABLE "life_asset" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"value" numeric(14, 2) NOT NULL,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"valued_on" date NOT NULL,
	"note" text,
	CONSTRAINT "life_asset_kind" CHECK ("life_asset"."kind" in ('property','vehicle','valuable','loan_given','debt','other')),
	CONSTRAINT "life_asset_currency" CHECK ("life_asset"."currency" in ('ARS','USD')),
	CONSTRAINT "life_asset_value_pos" CHECK ("life_asset"."value" >= 0)
);
--> statement-breakpoint
CREATE TABLE "planned_purchase" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"price" numeric(14, 2) NOT NULL,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"priority" integer DEFAULT 2 NOT NULL,
	"want_by" date,
	"wait_until" date,
	"alternatives" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'thinking' NOT NULL,
	"note" text,
	"decided_at" timestamp with time zone,
	CONSTRAINT "planned_purchase_status" CHECK ("planned_purchase"."status" in ('thinking','bought','dropped')),
	CONSTRAINT "planned_purchase_priority" CHECK ("planned_purchase"."priority" between 1 and 3),
	CONSTRAINT "planned_purchase_currency" CHECK ("planned_purchase"."currency" in ('ARS','USD')),
	CONSTRAINT "planned_purchase_price_pos" CHECK ("planned_purchase"."price" > 0)
);
--> statement-breakpoint
CREATE TABLE "savings_goal" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"target" numeric(14, 2) NOT NULL,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"account_id" uuid,
	"monthly" numeric(14, 2),
	"start_date" date NOT NULL,
	"due_date" date,
	"goal_id" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "savings_goal_status" CHECK ("savings_goal"."status" in ('active','done','dropped')),
	CONSTRAINT "savings_goal_currency" CHECK ("savings_goal"."currency" in ('ARS','USD')),
	CONSTRAINT "savings_goal_target_pos" CHECK ("savings_goal"."target" > 0)
);
--> statement-breakpoint
CREATE TABLE "savings_move" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"day" date NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "savings_move_nonzero" CHECK ("savings_move"."amount" <> 0)
);
--> statement-breakpoint
CREATE INDEX "life_asset_ws" ON "life_asset" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "planned_purchase_ws" ON "planned_purchase" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "savings_goal_ws" ON "savings_goal" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "savings_move_goal" ON "savings_move" USING btree ("goal_id","day");