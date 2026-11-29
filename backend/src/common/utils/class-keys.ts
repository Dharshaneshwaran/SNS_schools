import type { PrismaService } from '../../prisma.service';

/**
 * Pupils' classes were typed in several ways over time: "10", "Grade 10",
 * "Grade X". The school structure (Academic Structure) is the one source of
 * truth, so these helpers map every spelling onto the class code ("10").
 */
export async function loadClasses(prisma: PrismaService) {
  return prisma.schoolClass.findMany({
    select: { code: true, name: true, sortOrder: true, sections: { select: { name: true }, orderBy: { name: 'asc' } } },
    orderBy: { sortOrder: 'asc' },
  });
}

export function classKeyMap(classes: { code: string; name: string }[]) {
  const map = new Map<string, string>();
  for (const c of classes) {
    map.set(c.code.toLowerCase(), c.code);
    map.set(c.name.toLowerCase(), c.code);
    map.set(`grade ${c.code}`.toLowerCase(), c.code);
  }
  return map;
}

/** The class code for any spelling; unknown values are returned unchanged. */
export function toClassCode(map: Map<string, string>, value: string | null | undefined): string {
  const v = (value ?? '').trim();
  return map.get(v.toLowerCase()) ?? v;
}

/** Every spelling a stored class value may have, for a database `in` filter. */
export function classSpellings(classes: { code: string; name: string }[], codes: string[]): string[] {
  const out = new Set<string>();
  for (const code of codes) {
    out.add(code);
    const match = classes.find((c) => c.code === code || c.name === code);
    if (match) {
      out.add(match.code);
      out.add(match.name);
      out.add(`Grade ${match.code}`);
    }
  }
  return [...out];
}
