// Bridge to the Phase 3 learning module (src/lib/learn.ts).
// learnFromUpload() saves the upload's measurements permanently as approved
// knowledge + a learned_designs row + a 'learn.upload' activity entry.
// This bridge converts the stored geometry ({slug, units, bounds,
// polylines}) into the UploadGeometry shape learnFromUpload expects
// ({bounds, closed, open}) and never throws: learning is best-effort from
// the upload's point of view — a learning failure must not fail an upload
// that already stored its design.
import type { Env } from './env';
import { learnFromUpload } from './learn';

export interface LearnUploadInput {
  userId: string;
  userName: string;
  designId: string;
  fileName: string;
  geometry: {
    bounds: [number, number, number, number];
    polylines: { closed: boolean; points: [number, number][] }[];
  };
}

export async function tryLearnFromUpload(env: Env, input: LearnUploadInput): Promise<boolean> {
  try {
    const closed = input.geometry.polylines.filter((p) => p.closed).length;
    await learnFromUpload(env, {
      userId: input.userId,
      userName: input.userName,
      designId: input.designId,
      fileName: input.fileName,
      geometry: {
        bounds: input.geometry.bounds,
        closed,
        open: input.geometry.polylines.length - closed,
      },
    });
    return true;
  } catch {
    return false;
  }
}
