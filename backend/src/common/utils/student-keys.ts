import type { PrismaService } from '../../prisma.service';

/**
 * Marks and attendance have been stored under different identifiers over time:
 * the StudentProfile id, the roll / student number ("STU-2325") or the User id.
 * Given any one of them, return all three so readers find the pupil's rows
 * whichever way they were written.
 */
export async function studentKeys(prisma: PrismaService, raw: string): Promise<string[]> {
  if (!raw) return [];
  const profile = await prisma.studentProfile.findFirst({
    where: { OR: [{ id: raw }, { studentId: raw }, { userId: raw }] },
    select: { id: true, studentId: true, userId: true },
  });
  if (!profile) return [raw];
  return Array.from(new Set([raw, profile.id, profile.studentId, profile.userId]));
}
