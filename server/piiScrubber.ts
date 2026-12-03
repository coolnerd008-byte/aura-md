/**
 * AuraMD Server-Side PII & HIPAA Confidentiality Scrubber
 * 
 * Enforces unconditional de-identification on all incoming and outgoing
 * payloads from ChatGPT, Claude, and external MCP tool invocations.
 */

export function scrubPiiText(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  let text = String(raw);

  // 1. National & Tax Identifiers
  // CNIC: 42201-1234567-1 or 4220112345671
  text = text.replace(/\b\d{5}[-\s]?\d{7}[-\s]?\d{1}\b/g, '[CNIC_REDACTED]');
  // US SSN: 123-45-6789
  text = text.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[SSN_REDACTED]');
  // Pakistan NTN (Tax Number): 1234567-8
  text = text.replace(/\b\d{7}[-\s]?\d{1}\b/g, '[NTN_REDACTED]');

  // 2. Contact Information
  // Email addresses
  text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[EMAIL_REDACTED]');
  // Phone numbers (International, Pakistani 03XX, landlines, standard US formats)
  text = text.replace(/\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,6}\b/g, (match) => {
    // Avoid redacting short clinical values like "120/80" or simple decimal numbers
    const digitsOnly = match.replace(/\D/g, '');
    return digitsOnly.length >= 7 ? '[PHONE_REDACTED]' : match;
  });

  // 3. Addresses and Locations
  text = text.replace(/\b(House|H|Apt|Flat|No|Block|Plot|Sector|Street|St|Road|Rd|Colony|Area|Mohalla|Phase)\.?\s*#?\d+[A-Za-z]?\b/gi, '[ADDRESS_REDACTED]');
  text = text.replace(/\b\d+\s+(Street|St|Road|Rd|Avenue|Ave|Drive|Dr|Lane|Ln|Court|Ct|Circle|Cir|Boulevard|Blvd)\b/gi, '[ADDRESS_REDACTED]');
  text = text.replace(/\b(lives in|resident of|located at|address is)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\b/gi, '$1 [LOCATION_REDACTED]');

  // 4. Specific Identifiers & Medical Record Numbers
  text = text.replace(/\b(MRN|MR#|Patient ID|Chart#|Record#)[:\s]*([A-Za-z0-9\-_]+)\b/gi, '$1: [MRN_REDACTED]');
  text = text.replace(/\bMRN[-_]?[A-Za-z0-9]{4,}\b/gi, '[MRN_REDACTED]');

  // 5. Patient Full Name clues (e.g. "Patient: John Doe" or "Name: Jane Doe")
  text = text.replace(/\b(Patient\s+Name|Pt\s+Name|Name)[:\s]+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\b/g, '$1: [PATIENT_NAME_REDACTED]');

  // 6. Generic long digit strings (9+ digits that aren't lab values)
  text = text.replace(/\b\d{9,16}\b/g, '[ID_REDACTED]');

  return text;
}

/**
 * Recursively scrubs any object, array, or nested JSON structure
 */
export function scrubPiiDeep<T>(val: T): T {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') {
    return scrubPiiText(val) as unknown as T;
  }
  if (Array.isArray(val)) {
    return val.map((item) => scrubPiiDeep(item)) as unknown as T;
  }
  if (typeof val === 'object') {
    const scrubbed: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (typeof v === 'string') {
        scrubbed[k] = scrubPiiText(v);
      } else {
        scrubbed[k] = scrubPiiDeep(v);
      }
    }
    return scrubbed as T;
  }
  return val;
}
