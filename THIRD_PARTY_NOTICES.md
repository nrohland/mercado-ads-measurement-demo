# Código de terceros

| Qué | Dónde | Origen | Licencia |
|---|---|---|---|
| Componentes Tremor: Checkbox, Popover, Select, Table, Tabs | `components/tremor/` | [tremorlabs/tremor](https://github.com/tremorlabs/tremor), commit `ca4d588` | Apache License 2.0, texto completo en [`third_party/tremor/LICENSE`](third_party/tremor/LICENSE) |
| Utilidades Tremor: `cx`, `focusInput`, `focusRing`, `hasErrorInput` | `lib/tremor-*.ts` | ídem | Apache License 2.0 |
| Tokens de animación de Tremor | `app/globals.css` | ídem (`src/globals.css`) | Apache License 2.0 |

**Cambios locales:**

- En los archivos copiados solo cambian las rutas de import. Cada archivo lleva un encabezado con el origen y la licencia.
- El lint excluye estos archivos para mantenerlos idénticos al original.

**Material usado solo como referencia (no se copió código):**

- [fivetran/dbt_ad_reporting](https://github.com/fivetran/dbt_ad_reporting), Apache-2.0. Sirvió como referencia de nombres de columnas para reportes de ads: `date_day`, `campaign_id`, `clicks`, `impressions`, `spend`, `conversions`, `conversions_value`.
- [diegosantm/margem-real-commerce-media](https://github.com/diegosantm/margem-real-commerce-media), MIT. De ahí sale la idea de comparar el ROAS de plataforma con el ROAS incremental y de calcular el ACoS de equilibrio como k × margen.

La paleta visual está inspirada en el sistema de diseño Andes UI. No se usan logos, marcas ni assets de Mercado Libre.
