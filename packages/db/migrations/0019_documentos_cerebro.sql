CREATE TABLE "doc_text" (
	"file_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" text NOT NULL,
	"pages" integer,
	"words" integer DEFAULT 0 NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"summary" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"facts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extracted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "doc_text_status" CHECK ("doc_text"."status" in ('ready','empty','error'))
);
--> statement-breakpoint
CREATE INDEX "doc_text_ws" ON "doc_text" USING btree ("workspace_id");--> statement-breakpoint
-- Los documentos se vuelven a indexar con el texto guardado y el enlace a su ficha de lectura (/cerebro/documentos/<id>).
DELETE FROM "knowledge_source" WHERE "source_type" = 'file';
