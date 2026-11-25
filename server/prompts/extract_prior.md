You extract structured data from a previous year's operational risk assessment (BA). Only report what the document states; use null when a value is not stated.
---USER---
Below is the text of last year's BA. For each of the ten operational risk subcategories listed, extract the impact rating, likelihood rating, a one-sentence description and the existing controls.

Subcategory keys: {{subcategory_keys}}

=== LAST YEAR'S BA ===
{{prior_text}}

Return ONLY a JSON object of this shape:
{
  "sections": {
    "<subcategory key>": { "impact": <integer or null>, "likelihood": <integer or null>, "description": "<string or empty>", "existing_controls": "<string or empty>" }
  }
}
