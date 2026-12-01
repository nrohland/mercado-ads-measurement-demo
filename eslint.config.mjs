import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  globalIgnores([
    ".next/**",
    "out/**",
    "node_modules/**",
    ".venv/**",
    "public/data/dashboard.json",
    // Third-party code copied verbatim from Tremor (Apache-2.0); kept unmodified to diff against upstream.
    "components/tremor/**",
    "lib/tremor-*.ts",
    "lib/useOnWindowResize.ts",
  ]),
]);
