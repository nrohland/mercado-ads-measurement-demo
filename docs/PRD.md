# PRD · Rentabilidad de Product Ads por campaña y SKU (v1)

**Estado:** propuesta para demo · **Datos:** sintéticos · **Última revisión:** diciembre 2026

## 1. Problema

Un vendedor que invierte en Product Ads ve ROAS y ACoS, pero no sabe si esos ads le dejan plata. Un ROAS de 6 es bueno para un producto con 30% de margen y malo para uno con 10%. Sin el margen del producto, el vendedor optimiza contra un número que no responde la pregunta que le importa.

Consecuencias:

- **Para el vendedor:** escala campañas que pierden plata, o recorta campañas rentables por miedo.
- **Para Mercado Ads:** el vendedor que pierde plata termina pausando campañas o abandona. La inversión se cae aunque el ROAS se vea bien.

En el demo, 3 de 10 campañas pierden plata. Concentran el 36% de la inversión y suman −US$ 24.403 de ganancia después de ads. La peor tiene un ROAS de 6,0x.

## 2. Usuarios

| Usuario | Qué necesita resolver |
|---|---|
| **Vendedor que anuncia** | ¿Qué campañas y qué publicaciones ganan plata con ads? ¿Dónde subo o bajo presupuesto? ¿Qué ACoS objetivo pongo? |
| **Equipo de cuentas de Mercado Ads** | ¿Qué anunciantes gastan por encima de su equilibrio y corren riesgo de abandonar? ¿Qué recomendación concreta llevo a la próxima reunión? |

## 3. Definiciones de métricas

Regla general: los ratios se calculan **después** de sumar el numerador y el denominador al nivel pedido. Nunca se promedian ratios de filas. La fuente de verdad es `sql/models/`, y el front usa las mismas fórmulas en `lib/metrics.ts`. Un test (`tests/metrics.test.mjs`) verifica que el front y el SQL coinciden.

| Métrica | Fórmula | Granularidad | Modelo SQL |
|---|---|---|---|
| Inversión | Σ costo de clics | día, campaña, SKU, categoría | `marts.ads_daily` |
| Ventas atribuidas | Σ ventas directas + Σ ventas indirectas | ídem | `marts.ads_daily` |
| ROAS | ventas atribuidas ÷ inversión | ídem | `marts.campaign_performance`, `marts.sku_performance` |
| ACoS | inversión ÷ ventas atribuidas | ídem | ídem |
| TACoS | inversión ÷ ventas totales (ads + orgánicas) de las publicaciones | día, SKU, categoría, cuenta (no campaña) | `marts.sku_performance`, `marts.category_performance`, `marts.account_daily` |
| CPC | inversión ÷ clics | todas | todas |
| CTR | clics ÷ impresiones | todas | todas |
| CVR | órdenes atribuidas ÷ clics | todas | todas |
| Contribución antes de ads (SKU) | precio − costo − comisión − envío a cargo del vendedor − impuestos | SKU | `marts.listing_unit_economics` |
| **ACoS de equilibrio (SKU)** | contribución antes de ads ÷ precio | SKU | `marts.listing_unit_economics` |
| ACoS de equilibrio (campaña, categoría) | Σ (ventas atribuidas × equilibrio del SKU) ÷ Σ ventas atribuidas | campaña, categoría | `marts.campaign_performance` |
| Ganancia después de ads | Σ contribución de las ventas atribuidas − inversión | todas | ídem |
| Acción de presupuesto | **Escalar** si ACoS ≤ 70% del equilibrio · **Mantener** si ACoS ≤ equilibrio · **Recortar** si ACoS > equilibrio | campaña | `marts.campaign_performance.budget_action` |
| Objetivo mal configurado | ACoS objetivo de la campaña > ACoS de equilibrio | campaña | `marts.campaign_performance.target_misconfigured` |

**Supuestos de la v1:**

- Toda venta atribuida es incremental (k = 1). Eso hace que el equilibrio sea optimista.
- El costo del producto lo carga el vendedor. Si no lo carga, se usa un ratio de costo por defecto de la categoría, y la interfaz lo marca como "Default de categoría".
- Para calcular el TACoS, la venta indirecta se cuenta en la publicación anunciada.

## 4. Requisitos v1

**Funcionales**

1. KPIs del período, con variación contra el período anterior de igual duración: inversión, ventas atribuidas, ROAS, ACoS contra equilibrio, TACoS, ganancia después de ads, CPC, CTR y CVR.
2. Tendencia diaria o semanal de la métrica elegida. Cuando la métrica es un ratio, se compara contra su equilibrio. Los eventos comerciales se marcan en el gráfico.
3. Tablas por campaña, por SKU y por categoría, ordenables, con totales.
4. Filtros por rango de fechas, campaña y categoría. Aplican a todas las vistas.
5. Vista "Mover presupuesto":
   - Clasificación de cada campaña (escalar, mantener o recortar).
   - Alerta de objetivo mal configurado.
   - Recomendación en texto.
   - Lista de publicaciones que pierden plata dentro de campañas que, en total, están en verde.
6. Columna "Origen del costo" por SKU.

**De datos**

- La fuente es una tabla diaria por campaña × publicación con estas columnas: impresiones, clics, inversión, órdenes y ventas directas e indirectas. Los nombres siguen la convención de los reportes de ads estándar.
- Se suman las ventas totales diarias por publicación y la economía unitaria por publicación (precio, costo, comisión, envío, impuestos).
- El SQL está escrito para BigQuery estándar y se prueba localmente en DuckDB. Un test parsea cada modelo con el dialecto de BigQuery.
- Frescura objetivo: D-1.

**No funcionales**

- Carga en menos de 2 s.
- Usable en mobile.
- No muestra datos de otros vendedores.

## 5. Priorización

| | Qué | Por qué ahora o por qué después |
|---|---|---|
| **v1 (este demo)** | Equilibrio por SKU, clasificación de campañas, alerta de objetivo, tablas y filtros | Responde la pregunta central con datos que ya existen, salvo el costo, que tiene un default. |
| **Siguiente** | Carga de costos del vendedor (manual o por planilla) y cobertura de costos como métrica | Sin costos reales, el equilibrio es una estimación. Es la dependencia más importante. |
| **Siguiente** | Vista multi-vendedor para el equipo de cuentas: ranking por inversión sobre el equilibrio | Prioriza a qué anunciantes llamar primero. |
| **Después** | ROAS incremental con experimentos de holdout para estimar k por categoría | Corrige el sesgo optimista. Requiere diseño experimental y volumen. La idea de comparar ROAS de plataforma contra ROAS incremental viene del proyecto abierto margem-real-commerce-media. |
| **Después** | Sugerencia automática de ACoS objetivo y aplicación con un clic | Necesita confianza en el equilibrio primero. |
| **Fuera de alcance** | Consultas en lenguaje natural | Se reevalúa cuando las métricas estén estables. |

## 6. Go-to-market y adopción

1. **Piloto (4 semanas):** 2 o 3 equipos de cuentas lo usan con 30 a 50 anunciantes medianos que ya cargan costos o los comparten en planilla.
   - Objetivo: validar que la recomendación se entiende y se aplica.
   - Medición: % de recomendaciones aplicadas y cambio en la inversión sobre el equilibrio.
2. **Beta en la consola:**
   - Pestaña "Rentabilidad" para vendedores con 30 días o más de Product Ads.
   - Banner contextual cuando una campaña tiene el objetivo por encima del equilibrio.
   - Pedido de carga de costo al entrar, con un ejemplo de cuánto cambia la recomendación.
3. **Disponibilidad general:**
   - Guía en el Centro de vendedores.
   - Un email con el resumen "tus campañas que ganan y las que pierden".
   - Material para que los equipos de cuentas lo usen en sus reuniones.

**Métricas de adopción y resultado**

| Tipo | Métrica |
|---|---|
| Adopción | % de anunciantes activos que abren la vista cada mes |
| Adopción | % de SKUs anunciados con costo cargado por el vendedor |
| Uso | % de recomendaciones aplicadas dentro de los 14 días |
| Resultado | Inversión sobre el equilibrio como % de la inversión total (meta: bajar) |
| Resultado | Retención de anunciantes a 90 días (meta: subir) |
| Resultado | Inversión total de los anunciantes que aplicaron recomendaciones, contra un grupo de control |

## 7. Riesgos y preguntas abiertas

- **Costos:** los vendedores pueden no cargarlos o cargarlos mal. Mitigación: default de categoría visible, rango de sensibilidad y validaciones (por ejemplo, costo mayor que el precio).
- **Incentivos:** recomendar "recortar" baja la inversión en el corto plazo. La recomendación prioriza "bajá el ACoS objetivo" sobre "recortá presupuesto", y se mide la retención a 90 días.
- **Atribución:** hay que definir la ventana y si la venta indirecta cuenta igual que la directa para el equilibrio.
- **Pregunta abierta:** ¿el umbral de 70% para escalar es fijo, o depende de la categoría y del objetivo del vendedor (crecimiento o rentabilidad)?
