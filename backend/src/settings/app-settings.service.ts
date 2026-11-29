import { Global, Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import {
  CONFIG_SECTIONS,
  type ConfigSection,
  type SettingsConfig,
  mergeWithDefaults,
  sanitizeSection,
} from './settings-defaults';

const CACHE_MS = 15_000;

/**
 * Read/write access to the Settings tabs for the rest of the backend
 * (login policy, faculty guard, notification gating). Cached for a few
 * seconds so hot paths don't hit the database on every request.
 */
@Injectable()
export class AppSettingsService {
  private cache: { at: number; value: SettingsConfig } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async getConfig(): Promise<SettingsConfig> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.value;
    try {
      const row = await this.prisma.schoolSettings.findUnique({
        where: { id: 'singleton' },
        select: { config: true },
      });
      const value = mergeWithDefaults(row?.config);
      this.cache = { at: Date.now(), value };
      return value;
    } catch {
      // If the DB is briefly unavailable fall back to the last known value / defaults.
      return this.cache?.value ?? mergeWithDefaults(null);
    }
  }

  async updateSection(section: ConfigSection, input: unknown) {
    if (!CONFIG_SECTIONS.includes(section)) {
      return { ok: false as const, errors: ['Unknown settings section.'] };
    }
    const { clean, errors } = sanitizeSection(section, input);
    if (errors.length) return { ok: false as const, errors };

    const current = await this.getConfigFresh();
    const next: SettingsConfig = {
      ...current,
      [section]: { ...current[section], ...clean },
    } as SettingsConfig;

    await this.prisma.schoolSettings.upsert({
      where: { id: 'singleton' },
      update: { config: next as never },
      create: { id: 'singleton', config: next as never },
    });
    this.cache = { at: Date.now(), value: next };
    return { ok: true as const, config: next, changed: clean };
  }

  private async getConfigFresh(): Promise<SettingsConfig> {
    this.cache = null;
    return this.getConfig();
  }

  invalidate() {
    this.cache = null;
  }
}

@Global()
@Module({
  providers: [AppSettingsService],
  exports: [AppSettingsService],
})
export class AppSettingsModule {}
