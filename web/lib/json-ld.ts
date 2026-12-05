/**
 * A schema.org node as the text of an inline `<script>`. JSON leaves `<`
 * as is, so a text containing `</script>` (item texts are model-written)
 * would end the script early and run the rest as markup; `<` reads as
 * the same character to every JSON parser.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
