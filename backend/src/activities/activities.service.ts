import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export const ACTIVITY_CATEGORIES = ['sports', 'club', 'cultural', 'co-scholastic'] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export class ActivityDto {
  name?: string;
  category?: string;
  classesInvolved?: string;
  coordinator?: string;
  description?: string;
}

/**
 * Co-curricular and extracurricular activities (sheet sections 8 and 9):
 * sports, clubs, cultural and co-scholastic activities, with the classes
 * each is open to and who runs it.
 */
@Injectable()
export class ActivitiesService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.activity.findMany({
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  private clean(data: ActivityDto, partial: boolean) {
    const out: Partial<Record<keyof ActivityDto, string>> = {};
    for (const key of ['name', 'category', 'classesInvolved', 'coordinator', 'description'] as const) {
      const v = data[key];
      if (typeof v === 'string') out[key] = v.trim();
    }
    if (!partial || out.name !== undefined) {
      if (!out.name) throw new BadRequestException('Activity name is required.');
    }
    if (!partial || out.category !== undefined) {
      if (!out.category || !ACTIVITY_CATEGORIES.includes(out.category as ActivityCategory)) {
        throw new BadRequestException(`category must be one of ${ACTIVITY_CATEGORIES.join(', ')}.`);
      }
    }
    return out;
  }

  async create(data: ActivityDto) {
    const clean = this.clean(data, false);
    const exists = await this.prisma.activity.findUnique({
      where: { category_name: { category: clean.category!, name: clean.name! } },
    });
    if (exists) throw new BadRequestException(`"${clean.name}" already exists in ${clean.category}.`);
    const last = await this.prisma.activity.aggregate({ _max: { sortOrder: true } });
    return this.prisma.activity.create({
      data: {
        name: clean.name!,
        category: clean.category!,
        classesInvolved: clean.classesInvolved ?? '',
        coordinator: clean.coordinator ?? '',
        description: clean.description ?? '',
        sortOrder: (last._max.sortOrder ?? 0) + 1,
      },
    });
  }

  async update(id: string, data: ActivityDto) {
    const existing = await this.prisma.activity.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Activity not found.');
    const clean = this.clean(data, true);
    return this.prisma.activity.update({ where: { id }, data: clean });
  }

  async remove(id: string) {
    const existing = await this.prisma.activity.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Activity not found.');
    await this.prisma.activity.delete({ where: { id } });
    return { deleted: true };
  }
}
