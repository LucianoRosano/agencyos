CREATE TABLE "diy_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"day" date NOT NULL,
	"kind" text DEFAULT 'progress' NOT NULL,
	"text" text NOT NULL,
	"resolved" boolean DEFAULT false NOT NULL,
	"solves" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diy_log_kind" CHECK ("diy_log"."kind" in ('progress','problem','solution','note'))
);
--> statement-breakpoint
CREATE TABLE "diy_project" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"kind" text DEFAULT 'electronics' NOT NULL,
	"status" text DEFAULT 'idea' NOT NULL,
	"goal" text,
	"budget" numeric(14, 2),
	"currency" text DEFAULT 'ARS' NOT NULL,
	"skill_id" uuid,
	"components" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tools" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"started_on" date,
	"finished_on" date,
	CONSTRAINT "diy_project_kind" CHECK ("diy_project"."kind" in ('electronics','woodwork','home','software','other')),
	CONSTRAINT "diy_project_status" CHECK ("diy_project"."status" in ('idea','planning','building','paused','done')),
	CONSTRAINT "diy_project_currency" CHECK ("diy_project"."currency" in ('ARS','USD'))
);
--> statement-breakpoint
CREATE TABLE "home_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"kind" text DEFAULT 'appliance' NOT NULL,
	"room" text,
	"brand" text,
	"model" text,
	"serial" text,
	"purchased_on" date,
	"price" numeric(14, 2),
	"currency" text DEFAULT 'ARS' NOT NULL,
	"store" text,
	"warranty_until" date,
	"invoice_ref" text,
	"note" text,
	CONSTRAINT "home_item_kind" CHECK ("home_item"."kind" in ('appliance','device','furniture','tool','vehicle','other')),
	CONSTRAINT "home_item_currency" CHECK ("home_item"."currency" in ('ARS','USD'))
);
--> statement-breakpoint
CREATE TABLE "home_maintenance" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"item_id" uuid,
	"every_months" integer NOT NULL,
	"last_done" date,
	"next_due" date NOT NULL,
	"note" text,
	CONSTRAINT "home_maintenance_every" CHECK ("home_maintenance"."every_months" between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "home_repair" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"item_id" uuid,
	"status" text DEFAULT 'open' NOT NULL,
	"who" text,
	"cost" numeric(14, 2),
	"currency" text DEFAULT 'ARS' NOT NULL,
	"opened_on" date NOT NULL,
	"done_on" date,
	"note" text,
	CONSTRAINT "home_repair_status" CHECK ("home_repair"."status" in ('open','waiting','done')),
	CONSTRAINT "home_repair_currency" CHECK ("home_repair"."currency" in ('ARS','USD'))
);
--> statement-breakpoint
CREATE INDEX "diy_log_project" ON "diy_log" USING btree ("project_id","day");--> statement-breakpoint
CREATE INDEX "diy_project_ws" ON "diy_project" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "home_item_ws" ON "home_item" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "home_maintenance_ws" ON "home_maintenance" USING btree ("workspace_id","next_due");--> statement-breakpoint
CREATE INDEX "home_repair_ws" ON "home_repair" USING btree ("workspace_id");