/**
 * CLI de administración (se corre en el servidor):
 *   pnpm admin reset-password <email>      → pide la nueva contraseña por stdin (sin eco en el historial)
 *   pnpm admin import-inicial <archivo.json> [--aplicar] → carga inicial de clientes, proyectos y vencimientos desde un archivo (primero muestra el plan)
 *   pnpm admin purgar-papelera
 *   pnpm admin copia-ahora                   → una copia de seguridad de cada espacio (la misma que hace el worker de noche)
 *   pnpm admin restaurar-copia <id> [--aplicar] → recupera lo que falte desde una copia, sin pisar ni borrar nada
 *   pnpm admin restaurar-zip <archivo.zip> <workspaceId> [--aplicar] → lo mismo desde un ZIP descargado
 */
import { createInterface } from "node:readline/promises";
import { closeDb } from "@agencyos/db";
import { adminSetPassword } from "../auth/reauth";
import { purgeTrash } from "../trash/service";

const [cmd, ...args] = process.argv.slice(2);
// Tareas largas de administración: sin statement_timeout (ver packages/db/src/client.ts).
process.env.AGENCYOS_ROLE ??= "script";

async function main() {
  switch (cmd) {
    case "reset-password": {
      const email = args[0];
      if (!email) throw new Error("Uso: pnpm admin reset-password <email>");
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const pw = await rl.question("Nueva contraseña (mín. 12): ");
      rl.close();
      await adminSetPassword(email, pw.trim());
      console.log("Contraseña actualizada y sesiones cerradas. El 2FA sigue activo.");
      break;
    }
    case "import-inicial": {
      const file = args.find((a) => !a.startsWith("--"));
      if (!file) {
        console.log(
          [
            "Uso: pnpm admin import-inicial <archivo.json> [--aplicar]   (sin --aplicar solo muestra el plan)",
            "Formato mínimo del archivo:",
            '  { "clients": [{ "name": "Cliente", "projects": [{ "name": "Sitio nuevo", "kind": "website", "status": "in_progress" }] }],',
            '    "personal": [], "reminders": [{ "title": "Renovar el dominio", "kind": "domain", "dueDate": "2027-03-01" }], "inbox": ["Cargar precios"] }',
          ].join("\n"),
        );
        break;
      }
      const { runInitialImport } = await import("./initial-import");
      await runInitialImport({ apply: args.includes("--aplicar"), file });
      break;
    }
    case "purgar-papelera": {
      console.log(`Elementos purgados: ${await purgeTrash()}`);
      break;
    }
    case "copia-ahora": {
      const { dailyBackups } = await import("../backups/service");
      console.log(await dailyBackups());
      break;
    }
    case "restaurar-copia":
    case "restaurar-zip": {
      const { loadBackupZip, restoreMissing } = await import("../backups/restore");
      const apply = args.includes("--aplicar");
      let src: { workspaceId: string; buf: Buffer };
      if (cmd === "restaurar-copia") {
        if (!args[0]) throw new Error("Uso: pnpm admin restaurar-copia <id> [--aplicar]");
        src = await loadBackupZip(args[0]);
      } else {
        if (!args[0] || !args[1]) throw new Error("Uso: pnpm admin restaurar-zip <archivo.zip> <workspaceId> [--aplicar]");
        const { readFile } = await import("node:fs/promises");
        src = { workspaceId: args[1], buf: await readFile(args[0]) };
      }
      const r = await restoreMissing(src.buf, { workspaceId: src.workspaceId, apply });
      const rows = Object.entries(r.counts).filter(([, c]) => c.missing > 0);
      console.log(`Copia del ${r.createdAt}. ${apply ? "Recuperado" : "Se recuperaría (nada se tocó; agregá --aplicar)"}:`);
      for (const [name, c] of rows) console.log(`  ${name}: ${c.missing} de ${c.inCopy}`);
      if (!rows.length) console.log("  Nada: todo lo de la copia ya está en la base.");
      break;
    }
    default:
      console.log(
        "Comandos: reset-password <email> · import-inicial <archivo.json> [--aplicar] · purgar-papelera · copia-ahora · restaurar-copia <id> [--aplicar] · restaurar-zip <zip> <workspaceId> [--aplicar]",
      );
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
