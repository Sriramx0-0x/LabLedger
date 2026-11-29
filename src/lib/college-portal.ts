import "server-only";
/**
 * Placeholder for the college portal integration that supplies the two
 * non-photo marks (portalMark1 / portalMark2). The real site will be wired in
 * once it's shared. Until then teachers enter these by hand or import a CSV.
 */
export type PortalMarks = { usn: string; labNumber: number; portalMark1: number | null; portalMark2: number | null };

export async function fetchPortalMarks(_subjectCode: string, _labNumber: number): Promise<PortalMarks[]> {
  return [];
}

export const portalConnected = false;
