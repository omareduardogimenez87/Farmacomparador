# Instrucciones para Claude: Ahorra+Sgo

App de comparación de precios para comprar en Santiago del Estero:
https://farmacomparador.vercel.app

## Quién la usa y cómo hablarle

- El dueño es Edu (Omar Eduardo Giménez). Trabaja en una farmacia y recién arranca en temas técnicos.
- Respondé siempre en español, paso a paso, con ejemplos prácticos.
- Si no estás seguro de un dato, decilo. No lo inventes.

## Reglas del proyecto

- **Rama de trabajo:** `claude/price-comparison-app-y99cag`. Commitear y subir solo ahí. Nunca forzar el push. No abrir pull requests salvo que Edu lo pida.
- **Publicación automática:** Vercel publica en producción cada push a esa rama, en 1 o 2 minutos. No hace falta `vercel deploy`. Para verificar el estado: `gh api repos/omareduardogimenez87/Farmacomparador/commits/<sha>/status`.
- **Antes de subir**, correr `npm test`: tienen que pasar todas las pruebas.
- **Puntajes de reputación** (`public/reputacion-tiendas.json`): no inventar puntajes ni motivos. Si un dato no está verificado, preguntarle a Edu antes de asignarlo.
- **IA:** usar solo Claude Haiku 5.5, con la clave propia de Edu (`ANTHROPIC_API_KEY` y `CLAVE_IA` en Vercel). Hoy no están cargadas, así que el asistente está apagado. Nunca pedir claves por el chat. Evitar gastos.
- Nunca commitear `.env.local` ni archivos con claves.

## Cómo funciona la comparación

- **Tiendas:** las 13 tiendas están en `lib/sitios.js` y los lectores de cada plataforma en `lib/plataformas.js`.
- **Orden:** primero lo más barato, contando las promos por cantidad. Nunca se muestran productos sin stock.
- **Rendimiento:** se compara por litro, kilo, metro o paño. En papel, la hoja doble cuenta x2.
- **Medicamentos:** precio por toma, agrupado por dosis. Se pregunta la dosis.
- **Mismo producto en varias tiendas:** se junta por código de barras. Si no hay código, se junta cuando tiene las mismas palabras y la misma medida (`juntarMismoProducto`).
- **Palabras con dos sentidos** (`SENTIDOS` en `lib/comparar.js`): la app pregunta qué se busca. Pasa con zapatillas, protector, jabón, cepillo, crema y pañales (bebé, niños o adulto). Los pañales también preguntan el talle.
- **Promos** (`lib/promos.js`): solo las válidas en Santiago del Estero. Se ocultan las vencidas y se muestra hasta cuándo vale cada una.
- **Mercado Libre:** solo como referencia de precios, con un enlace por producto.
