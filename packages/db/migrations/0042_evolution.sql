CREATE TABLE "dependency_report" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"items" jsonb NOT NULL,
	"summary" jsonb NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evolution_snapshot" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"period" text NOT NULL,
	"metrics" jsonb NOT NULL,
	"report" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "improvement" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"fingerprint" text NOT NULL,
	"source" text NOT NULL,
	"area" text NOT NULL,
	"title" text NOT NULL,
	"problem" text NOT NULL,
	"current" text NOT NULL,
	"proposal" text NOT NULL,
	"rationale" text NOT NULL,
	"benefit" text NOT NULL,
	"cost" text NOT NULL,
	"complexity" text DEFAULT 'media' NOT NULL,
	"risks" text NOT NULL,
	"dependencies" text DEFAULT '' NOT NULL,
	"priority" integer DEFAULT 3 NOT NULL,
	"plan" text NOT NULL,
	"verification" text NOT NULL,
	"autonomy_level" integer DEFAULT 3 NOT NULL,
	"status" text DEFAULT 'discovered' NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"evidence_hash" text DEFAULT '' NOT NULL,
	"occurrences" integer DEFAULT 1 NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"learnings" text,
	"review_at" date,
	"baseline" jsonb,
	"outcome" jsonb,
	CONSTRAINT "improvement_status_chk" CHECK ("improvement"."status" in ('discovered','researching','proposed','approved','in_development','testing','ready','deployed','rejected','deferred')),
	CONSTRAINT "improvement_complexity_chk" CHECK ("improvement"."complexity" in ('baja','media','alta')),
	CONSTRAINT "improvement_level_chk" CHECK ("improvement"."autonomy_level" between 1 and 3)
);
--> statement-breakpoint
CREATE TABLE "tech_radar_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"ring" text DEFAULT 'assess' NOT NULL,
	"origin" text DEFAULT 'evaluando' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"url" text,
	"docs_url" text,
	"repo_url" text,
	"version" text,
	"latest_version" text,
	"license" text,
	"price" text,
	"maintenance" text,
	"compatibility" text,
	"benefits" text,
	"limitations" text,
	"risks" text,
	"alternatives" text,
	"recommendation" text,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "tech_radar_ring_chk" CHECK ("tech_radar_item"."ring" in ('adopt','trial','assess','hold','reject'))
);
--> statement-breakpoint
CREATE INDEX "dependency_report_at" ON "dependency_report" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "evolution_snapshot_period" ON "evolution_snapshot" USING btree ("workspace_id","period");--> statement-breakpoint
CREATE UNIQUE INDEX "improvement_fp" ON "improvement" USING btree ("workspace_id","fingerprint");--> statement-breakpoint
CREATE INDEX "improvement_status" ON "improvement" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "tech_radar_name" ON "tech_radar_item" USING btree ("workspace_id","name");