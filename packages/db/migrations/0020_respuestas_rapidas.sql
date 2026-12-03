CREATE TABLE "quick_reply" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"channel" text DEFAULT 'any' NOT NULL,
	"use_count" integer DEFAULT 0 NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "quick_reply_channel" CHECK ("quick_reply"."channel" in ('any','whatsapp','email'))
);
--> statement-breakpoint
CREATE INDEX "quick_reply_ws" ON "quick_reply" USING btree ("workspace_id");