CREATE TABLE "agency_memory" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"scope" text NOT NULL,
	"scope_ref" text,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"source" text DEFAULT 'user' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"expires_on" date,
	CONSTRAINT "agency_memory_scope" CHECK ("agency_memory"."scope" in ('personal', 'business', 'project', 'department', 'task')),
	CONSTRAINT "agency_memory_source" CHECK ("agency_memory"."source" in ('user', 'agent', 'mission'))
);
--> statement-breakpoint
CREATE TABLE "agency_mission" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"request" text NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"report_md" text,
	"conflicts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"executed_at" timestamp with time zone,
	CONSTRAINT "agency_mission_status" CHECK ("agency_mission"."status" in ('planned', 'done', 'partial', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "agency_mission_task" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"mission_id" uuid NOT NULL,
	"index" integer NOT NULL,
	"department" text NOT NULL,
	"agent_key" text NOT NULL,
	"instruction" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"result_md" text,
	"signal" text,
	"data" jsonb,
	"run_id" uuid,
	"task_id" uuid,
	"error" text,
	"ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "agency_mission_task_status" CHECK ("agency_mission_task"."status" in ('pending', 'done', 'failed', 'queued', 'needs_key', 'task_created', 'skipped'))
);
--> statement-breakpoint
CREATE TABLE "agency_opportunity" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"rationale" text,
	"potential" integer DEFAULT 3 NOT NULL,
	"risks" text,
	"cost_estimate" text,
	"next_steps" text,
	"status" text DEFAULT 'nueva' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"source_key" text,
	"source_url" text,
	"venture_id" uuid,
	CONSTRAINT "agency_opportunity_kind" CHECK ("agency_opportunity"."kind" in ('negocio', 'producto', 'mercado', 'startup', 'herramienta', 'cliente', 'inversion', 'tendencia')),
	CONSTRAINT "agency_opportunity_status" CHECK ("agency_opportunity"."status" in ('nueva', 'evaluando', 'en_marcha', 'hecha', 'descartada')),
	CONSTRAINT "agency_opportunity_source" CHECK ("agency_opportunity"."source" in ('manual', 'scanner', 'intel', 'research', 'mission')),
	CONSTRAINT "agency_opportunity_potential" CHECK ("agency_opportunity"."potential" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "agency_report" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"period" text NOT NULL,
	"title" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "agency_report_kind" CHECK ("agency_report"."kind" in ('daily', 'weekly', 'monthly'))
);
--> statement-breakpoint
CREATE TABLE "intel_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"url_hash" text NOT NULL,
	"publisher" text,
	"published_at" timestamp with time zone,
	"summary" text,
	"reliability" text DEFAULT 'media' NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"matched" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"affects_you" text,
	"saved_at" timestamp with time zone,
	"dismissed_at" timestamp with time zone,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intel_item_reliability" CHECK ("intel_item"."reliability" in ('alta', 'media', 'baja'))
);
--> statement-breakpoint
CREATE TABLE "invest_committee" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"symbol" text NOT NULL,
	"name" text,
	"verdict" text NOT NULL,
	"score" integer NOT NULL,
	"report" jsonb NOT NULL,
	CONSTRAINT "invest_committee_verdict" CHECK ("invest_committee"."verdict" in ('favorable', 'neutral', 'desfavorable'))
);
--> statement-breakpoint
CREATE TABLE "research" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"topic" text NOT NULL,
	"kind" text NOT NULL,
	"areas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conclusions_md" text,
	"synthesis_run_id" uuid,
	"collected_at" timestamp with time zone,
	"collect_errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "research_kind" CHECK ("research"."kind" in ('general', 'financiera', 'empresarial', 'tecnologica', 'academica'))
);
--> statement-breakpoint
CREATE TABLE "research_source" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"research_id" uuid NOT NULL,
	"area" text NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"publisher" text,
	"published_at" timestamp with time zone,
	"excerpt" text,
	"reliability" text DEFAULT 'media' NOT NULL,
	"origin" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "research_source_reliability" CHECK ("research_source"."reliability" in ('alta', 'media', 'baja'))
);
--> statement-breakpoint
CREATE TABLE "venture" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'activo' NOT NULL,
	"description" text,
	"website" text,
	"currency" text DEFAULT 'ARS' NOT NULL,
	"shop_id" uuid,
	"woo_url" text,
	"woo_integration_id" uuid,
	"woo_synced_at" timestamp with time zone,
	"woo_error" text,
	"woo_snapshot" jsonb,
	"viability" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "venture_kind" CHECK ("venture"."kind" in ('libreria', 'editorial', 'mayorista', 'tienda', 'servicios', 'otro')),
	CONSTRAINT "venture_status" CHECK ("venture"."status" in ('activo', 'idea', 'pausado', 'cerrado')),
	CONSTRAINT "venture_currency" CHECK ("venture"."currency" in ('ARS', 'USD'))
);
--> statement-breakpoint
CREATE TABLE "venture_contact" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"venture_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"url" text,
	"notes" text,
	"rating" integer,
	"lead_days" integer,
	"min_order" text,
	CONSTRAINT "venture_contact_kind" CHECK ("venture_contact"."kind" in ('competitor', 'supplier'))
);
--> statement-breakpoint
CREATE TABLE "venture_month" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"venture_id" uuid NOT NULL,
	"month" text NOT NULL,
	"sales" numeric(14, 2) DEFAULT '0' NOT NULL,
	"cogs" numeric(14, 2) DEFAULT '0' NOT NULL,
	"expenses" numeric(14, 2) DEFAULT '0' NOT NULL,
	"orders" integer,
	"new_customers" integer,
	"source" text DEFAULT 'manual' NOT NULL,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venture_month_source" CHECK ("venture_month"."source" in ('manual', 'woo'))
);
--> statement-breakpoint
CREATE TABLE "venture_price" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"venture_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"product" text NOT NULL,
	"price" numeric(14, 2) NOT NULL,
	"our_price" numeric(14, 2),
	"checked_on" date NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "job_run" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ms" integer DEFAULT 0 NOT NULL,
	"ok" boolean NOT NULL,
	"error" text,
	"result" text
);
--> statement-breakpoint
ALTER TABLE "decision_eval" DROP CONSTRAINT "decision_eval_kind";--> statement-breakpoint
CREATE INDEX "agency_memory_ws" ON "agency_memory" USING btree ("workspace_id","scope");--> statement-breakpoint
CREATE INDEX "agency_mission_ws" ON "agency_mission" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "agency_mission_task_mission" ON "agency_mission_task" USING btree ("mission_id","index");--> statement-breakpoint
CREATE INDEX "agency_mission_task_agent" ON "agency_mission_task" USING btree ("workspace_id","agent_key","created_at");--> statement-breakpoint
CREATE INDEX "agency_opportunity_ws" ON "agency_opportunity" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "agency_opportunity_key" ON "agency_opportunity" USING btree ("workspace_id","source_key");--> statement-breakpoint
CREATE UNIQUE INDEX "agency_report_period" ON "agency_report" USING btree ("workspace_id","kind","period");--> statement-breakpoint
CREATE UNIQUE INDEX "intel_item_uq" ON "intel_item" USING btree ("workspace_id","url_hash");--> statement-breakpoint
CREATE INDEX "intel_item_channel" ON "intel_item" USING btree ("workspace_id","channel","published_at");--> statement-breakpoint
CREATE INDEX "invest_committee_ws" ON "invest_committee" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "research_ws" ON "research" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "research_source_uq" ON "research_source" USING btree ("research_id","url");--> statement-breakpoint
CREATE INDEX "venture_ws" ON "venture" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "venture_contact_venture" ON "venture_contact" USING btree ("venture_id");--> statement-breakpoint
CREATE UNIQUE INDEX "venture_month_uq" ON "venture_month" USING btree ("venture_id","month");--> statement-breakpoint
CREATE INDEX "venture_month_ws" ON "venture_month" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "venture_price_venture" ON "venture_price" USING btree ("venture_id","product");--> statement-breakpoint
CREATE INDEX "job_run_name" ON "job_run" USING btree ("name","started_at");--> statement-breakpoint
CREATE INDEX "job_run_started" ON "job_run" USING btree ("started_at");--> statement-breakpoint
ALTER TABLE "decision_eval" ADD CONSTRAINT "decision_eval_kind" CHECK ("decision_eval"."kind" in ('sale', 'purchase', 'installments', 'business', 'compare', 'import'));