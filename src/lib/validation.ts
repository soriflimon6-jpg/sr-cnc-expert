// Upload validation stubs — Phase 1 has NO upload endpoint.
// These are the rules the later upload phase must enforce server-side.
// Owner rule (2026-12-02): Admin-only uploads; customers may upload ONLY a
// complete design file (DXF/SVG/STL) as personal storage — NEVER photos.
// Offline: no upload, no download, no sharing (view only).

export const UPLOAD_LIMITS = {
  /** Complete design files a customer may store for themselves. */
  CUSTOMER_DESIGN_EXTENSIONS: ['.dxf', '.svg', '.stl'] as const,
  CUSTOMER_DESIGN_MAX_BYTES: 25 * 1024 * 1024, // 25 MB
  /** Admin-only learning material (tutorials, references, backups). */
  ADMIN_EXTENSIONS: ['.dxf', '.svg', '.stl', '.pdf', '.mp4', '.jpg', '.jpeg', '.png', '.webp', '.zip'] as const,
  ADMIN_MAX_BYTES: 200 * 1024 * 1024, // 200 MB
} as const;

export type UploadRole = 'admin' | 'customer';

export interface ValidationResult {
  ok: boolean;
  reason?: string;
  reasonBn?: string;
}

/** Extension check only. Real upload code must ALSO sniff magic bytes server-side. */
export function validateUploadFile(role: UploadRole, filename: string, sizeBytes: number): ValidationResult {
  const lower = filename.toLowerCase();
  const ext = lower.slice(lower.lastIndexOf('.'));
  if (role === 'customer') {
    if (!(UPLOAD_LIMITS.CUSTOMER_DESIGN_EXTENSIONS as readonly string[]).includes(ext)) {
      return {
        ok: false,
        reason: 'Customers may only upload a complete design file (DXF, SVG or STL). Photos are not accepted.',
        reasonBn: 'শুধুমাত্র সম্পূর্ণ ডিজাইন ফাইল (DXF, SVG বা STL) আপলোড করা যাবে। ছবি আপলোড করা যাবে না।',
      };
    }
    if (sizeBytes > UPLOAD_LIMITS.CUSTOMER_DESIGN_MAX_BYTES) {
      return { ok: false, reason: 'File is larger than 25 MB.', reasonBn: 'ফাইলটি ২৫ MB-এর বেশি।' };
    }
    return { ok: true };
  }
  if (!(UPLOAD_LIMITS.ADMIN_EXTENSIONS as readonly string[]).includes(ext)) {
    return { ok: false, reason: `File type ${ext} is not allowed.`, reasonBn: `এই ধরনের ফাইল (${ext}) অনুমোদিত নয়।` };
  }
  if (sizeBytes > UPLOAD_LIMITS.ADMIN_MAX_BYTES) {
    return { ok: false, reason: 'File is larger than 200 MB.', reasonBn: 'ফাইলটি ২০০ MB-এর বেশি।' };
  }
  return { ok: true };
}
