# Medición de rentabilidad de Product Ads · demo

**[Ver el dashboard →](https://mercado-ads-measurement-demo.vercel.app)** · [PRD](docs/PRD.md)

Un producto de datos chico que responde la pregunta que ROAS y ACoS no responden: **¿cada dólar que invierto en ads me deja plata?** Compara el ACoS de cada campaña y SKU contra su **ACoS de equilibrio**, que se calcula con el margen del producto antes de ads. Después recomienda dónde mover presupuesto.

> Demo con datos sintéticos. No tiene ningún tipo de relación con Mercado Libre ni con Mercado Ads, y no usa datos reales.

Con los datos del demo:

- 3 de 10 campañas pierden plata. Concentran el 36% de la inversión y suman −US$ 24.403 después de ads.
- La campaña que más pierde tiene un ROAS de 6,0x. Se ve bien, pero vende electrónica con un margen del 10%.
- La ganancia total da positiva (US$ 100.174) porque las campañas ganadoras compensan. Por eso el número agregado no alcanza.

## Qué incluye

| Pieza | Dónde |
|---|---|
| Generador de datos sintéticos con semilla fija: 1 vendedor, 4 categorías, 32 publicaciones y 10 campañas de Product Ads, del 1/1 al 30/11/2026 | `scripts/generate_data.py` |
| Modelos SQL en BigQuery estándar, ejecutados en DuckDB | `sql/models/` |
| Export a un JSON estático para el front | `scripts/export_dashboard_data.py` → `public/data/dashboard.json` |
| Dashboard (Next.js, React, Tailwind, componentes Tremor y Recharts) | `app/`, `components/` |
| Capa de métricas del front, con las mismas fórmulas que el SQL | `lib/metrics.ts` |
| PRD de una página | `docs/PRD.md` |
| Tests | `tests/` |

**Patrones armados en los datos:**

- Estacionalidad mensual y semanal.
- Eventos: Hot Sale, Día del Padre, Día del Niño, Día de la Madre, CyberMonday y Black Friday. Las fechas son aproximadas.
- Presupuestos diarios que topean en los picos.
- Campañas por tipo:
  - 2 ganadoras.
  - 2 perdedoras, una de ellas con ROAS "bueno".
  - Una con el ACoS objetivo mal configurado.
  - Una estacional de Hot Sale.
  - Una nueva que todavía está aprendiendo.
- 5 publicaciones sin costo cargado, que usan el default de la categoría.

## Cómo correrlo

Requisitos: Node 20 o superior y Python 3.10 o superior.

```bash
npm run demo
```

Ese comando hace todo:

1. Crea `.venv` e instala DuckDB y sqlglot.
2. Genera los datos y construye los modelos en `data/mercado_ads.duckdb`.
3. Exporta el JSON.
4. Instala las dependencias de npm.
5. Levanta el dashboard en http://localhost:3000.

Otros comandos:

| Comando | Qué hace |
|---|---|
| `npm run data` | Regenera solo los datos y el JSON |
| `npm test` | Paridad entre el front y el SQL, y checks de seguridad del build |
| `.venv/bin/python -m unittest discover -s tests` | Portabilidad a BigQuery, determinismo e historias de los datos |
| `npm run build` | Export estático en `out/`, el mismo que se publica en Vercel |
| `npm run lint` y `npm run typecheck` | Lint y chequeo de tipos |

Para explorar el SQL:

```bash
.venv/bin/python -c "import duckdb; print(duckdb.connect('data/mercado_ads.duckdb').sql('SELECT * FROM marts.campaign_performance'))"
```

## Cómo se definen las métricas

Los ratios siempre se calculan **después** de sumar el numerador y el denominador. Nunca se promedian ratios de filas.

| Métrica | Fórmula |
|---|---|
| ROAS | ventas atribuidas ÷ inversión |
| ACoS | inversión ÷ ventas atribuidas |
| TACoS | inversión ÷ ventas totales (ads + orgánicas) de las publicaciones |
| CPC | inversión ÷ clics |
| CTR | clics ÷ impresiones |
| CVR | órdenes atribuidas ÷ clics |
| Ventas atribuidas | directas + indirectas |
| ACoS de equilibrio (SKU) | (precio − costo − comisión − envío a cargo del vendedor − impuestos) ÷ precio |
| ACoS de equilibrio (campaña, categoría) | contribución de las ventas atribuidas ÷ ventas atribuidas |
| Ganancia después de ads | contribución de las ventas atribuidas − inversión |
| Acción de presupuesto | **Escalar** si ACoS ≤ 70% del equilibrio · **Mantener** hasta el 100% · **Recortar** por encima |

Las definiciones completas, los supuestos (incrementalidad k = 1, costo por defecto por categoría) y la priorización están en el [PRD](docs/PRD.md). En la vista "Mover presupuesto", un control de **incrementalidad k** muestra cuántas campañas pierden plata si solo una parte de las ventas atribuidas es incremental.

**Cómo se garantiza que el SQL y el dashboard dicen lo mismo:**

- `tests/test_data.py` parsea cada modelo con el dialecto de BigQuery (sqlglot) y rechaza sintaxis propia de DuckDB.
- `tests/metrics.test.mjs` compara los resultados del front (`lib/metrics.ts`) contra las salidas de los modelos SQL que van dentro del JSON: campaña, SKU, categoría, cuenta y la clasificación de presupuesto.

## Deploy

El sitio es un export estático. Vercel no necesita Python ni variables de entorno, porque `public/data/dashboard.json` está commiteado. `vercel.json` define el build (`npm run build`), la carpeta `out/` y headers de seguridad (CSP, X-Frame-Options y otros). El script `scripts/harden-static-html.mjs` agrega hashes CSP a los scripts inline de cada build.

## Cómo lo construí

Lo armé con Claude Code trabajando como agente, con subagentes para tareas separadas:

1. **Reutilización:** partí de un proyecto propio anterior (DuckDB + SQL + Next.js en Vercel, sobre una marca DTC simulada). Reusé la arquitectura, el export estático, la CSP endurecida y el CI de seguridad. El dominio, los datos, el SQL y el front son nuevos.
2. **Investigación:** un subagente revisó Tremor, dbt_ad_reporting de Fivetran y margem-real-commerce-media, con sus licencias. El detalle está en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
3. **Definición:** antes de escribir código, una ronda de preguntas estilo "grill me" cerró cada decisión de diseño: mercado, moneda, alcance, fórmula de equilibrio, reglas de presupuesto y vistas.
4. **Construcción:** generador, SQL, tests de paridad y dashboard. Lo verifiqué en navegador, en desktop y mobile, con un smoke test de Playwright.
5. **Revisión:** un subagente experto en visualización revisó capturas reales. Sus cambios principales:
   - Ganancia como primera KPI.
   - Aviso de campañas que pierden plata.
   - Scatter con zona de pérdida y etiquetas directas.
   - Contraste AA en textos chicos.
   - Cards en mobile.
   - Control de incrementalidad.

## Fuera de alcance

- dbt.
- Consultas en lenguaje natural.
- Datos reales.
- Vista multi-vendedor y carga real de costos. Están priorizadas en el PRD.

## Licencia

[MIT](LICENSE) para el código de este repo. Los componentes copiados de Tremor mantienen su licencia Apache 2.0 (ver [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
