#!/usr/bin/env node
// One command for local use: `npm run demo`.
// Creates .venv, installs Python deps, generates the synthetic data, builds the DuckDB models,
// exports the dashboard JSON, installs npm deps and starts the dev server.
// `npm run data` (--data-only) stops after the export.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataOnly = process.argv.includes("--data-only");
const windows = process.platform === "win32";

function run(command, args, label) {
  console.log(`\n▶ ${label}`);
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", shell: windows });
  if (result.status !== 0) {
    console.error(`✖ Falló: ${label}`);
    process.exit(result.status ?? 1);
  }
}

function findPython() {
  for (const candidate of windows ? ["py", "python", "python3"] : ["python3", "python"]) {
    const probe = spawnSync(candidate, ["-c", "import sys; assert sys.version_info >= (3, 10)"], { shell: windows });
    if (probe.status === 0) return candidate;
  }
  console.error("✖ Hace falta Python 3.10 o superior.");
  process.exit(1);
}

const venvPython = path.join(root, ".venv", windows ? "Scripts/python.exe" : "bin/python");
if (!existsSync(venvPython)) run(findPython(), ["-m", "venv", ".venv"], "Creando entorno virtual de Python (.venv)");
run(venvPython, ["-m", "pip", "install", "--quiet", "-r", "requirements.txt"], "Instalando dependencias de Python");
run(venvPython, ["scripts/generate_data.py"], "Generando datos sintéticos y modelos SQL en DuckDB");
run(venvPython, ["scripts/export_dashboard_data.py"], "Exportando public/data/dashboard.json");

if (dataOnly) process.exit(0);

if (!existsSync(path.join(root, "node_modules"))) run("npm", ["install", "--no-audit", "--no-fund"], "Instalando dependencias de npm");
run("npm", ["run", "dev"], "Levantando el dashboard en http://localhost:3000");
