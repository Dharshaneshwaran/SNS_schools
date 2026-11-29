/**
 * Defaults and validation for the Settings tabs stored in
 * SchoolSettings.config (JSON). Every section is validated field by field
 * so a bad payload can never write junk into the database.
 */

export interface SecuritySettings {
  minPasswordLength: number; // 6-32
  requireComplexPassword: boolean; // upper + lower + digit
  maxFailedLogins: number; // 3-20, failed tries before lock-out
  lockoutMinutes: number; // 1-1440
  idleTimeoutMinutes: number; // 5-10080, a device is signed out after this much inactivity
  maxActiveDevices: number; // 1-20, oldest session is signed out beyond this
}

export interface FacultyAccessSettings {
  markAttendance: boolean;
  postHomework: boolean;
  enterMarks: boolean;
  manageTimetable: boolean;
  requestSubstitutions: boolean;
}

export interface NotificationSettings {
  pushEnabled: boolean;
  notifyLeave: boolean;
  notifyChat: boolean;
  notifyAnnouncements: boolean;
  quietHoursEnabled: boolean;
  quietStart: string; // HH:MM
  quietEnd: string; // HH:MM
}

export interface AppearanceSettings {
  defaultTheme: 'classic' | 'modern';
  colorMode: 'light' | 'dark';
  accentColor: string; // #RRGGBB
  compactTables: boolean;
}

export interface DataSettings {
  auditRetentionDays: number; // 30-3650
}

export interface SettingsConfig {
  security: SecuritySettings;
  facultyAccess: FacultyAccessSettings;
  notifications: NotificationSettings;
  appearance: AppearanceSettings;
  data: DataSettings;
}

export type ConfigSection = keyof SettingsConfig;
export const CONFIG_SECTIONS: ConfigSection[] = [
  'security',
  'facultyAccess',
  'notifications',
  'appearance',
  'data',
];

export const DEFAULT_CONFIG: SettingsConfig = {
  security: {
    minPasswordLength: 6,
    requireComplexPassword: false,
    maxFailedLogins: 5,
    lockoutMinutes: 15,
    idleTimeoutMinutes: 480,
    maxActiveDevices: 5,
  },
  facultyAccess: {
    markAttendance: true,
    postHomework: true,
    enterMarks: true,
    manageTimetable: true,
    requestSubstitutions: true,
  },
  notifications: {
    pushEnabled: true,
    notifyLeave: true,
    notifyChat: true,
    notifyAnnouncements: true,
    quietHoursEnabled: false,
    quietStart: '21:00',
    quietEnd: '06:00',
  },
  appearance: {
    defaultTheme: 'classic',
    colorMode: 'light',
    accentColor: '#E8832A',
    compactTables: false,
  },
  data: {
    auditRetentionDays: 365,
  },
};

type Rule =
  | { type: 'bool' }
  | { type: 'int'; min: number; max: number }
  | { type: 'enum'; values: string[] }
  | { type: 'time' }
  | { type: 'color' };

const RULES: { [S in ConfigSection]: Record<string, Rule> } = {
  security: {
    minPasswordLength: { type: 'int', min: 6, max: 32 },
    requireComplexPassword: { type: 'bool' },
    maxFailedLogins: { type: 'int', min: 3, max: 20 },
    lockoutMinutes: { type: 'int', min: 1, max: 1440 },
    idleTimeoutMinutes: { type: 'int', min: 5, max: 10080 },
    maxActiveDevices: { type: 'int', min: 1, max: 20 },
  },
  facultyAccess: {
    markAttendance: { type: 'bool' },
    postHomework: { type: 'bool' },
    enterMarks: { type: 'bool' },
    manageTimetable: { type: 'bool' },
    requestSubstitutions: { type: 'bool' },
  },
  notifications: {
    pushEnabled: { type: 'bool' },
    notifyLeave: { type: 'bool' },
    notifyChat: { type: 'bool' },
    notifyAnnouncements: { type: 'bool' },
    quietHoursEnabled: { type: 'bool' },
    quietStart: { type: 'time' },
    quietEnd: { type: 'time' },
  },
  appearance: {
    defaultTheme: { type: 'enum', values: ['classic', 'modern'] },
    colorMode: { type: 'enum', values: ['light', 'dark'] },
    accentColor: { type: 'color' },
    compactTables: { type: 'bool' },
  },
  data: {
    auditRetentionDays: { type: 'int', min: 30, max: 3650 },
  },
};

/** Returns only valid fields; invalid ones are collected in `errors`. */
export function sanitizeSection(
  section: ConfigSection,
  input: unknown,
): { clean: Record<string, unknown>; errors: string[] } {
  const clean: Record<string, unknown> = {};
  const errors: string[] = [];
  if (!input || typeof input !== 'object') {
    return { clean, errors: ['Expected an object.'] };
  }
  const rules = RULES[section];
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const rule = rules[key];
    if (!rule) continue; // ignore unknown keys
    switch (rule.type) {
      case 'bool':
        if (typeof value === 'boolean') clean[key] = value;
        else errors.push(`${key} must be true or false.`);
        break;
      case 'int': {
        const n = typeof value === 'string' ? Number(value) : value;
        if (typeof n === 'number' && Number.isInteger(n) && n >= rule.min && n <= rule.max) {
          clean[key] = n;
        } else {
          errors.push(`${key} must be a whole number between ${rule.min} and ${rule.max}.`);
        }
        break;
      }
      case 'enum':
        if (typeof value === 'string' && rule.values.includes(value)) clean[key] = value;
        else errors.push(`${key} must be one of: ${rule.values.join(', ')}.`);
        break;
      case 'time':
        if (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) clean[key] = value;
        else errors.push(`${key} must be a time in HH:MM format.`);
        break;
      case 'color':
        if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) clean[key] = value.toUpperCase();
        else errors.push(`${key} must be a hex colour like #E8832A.`);
        break;
    }
  }
  return { clean, errors };
}

/** Merge stored JSON over the defaults (stored values are re-validated). */
export function mergeWithDefaults(stored: unknown): SettingsConfig {
  const result: SettingsConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  if (!stored || typeof stored !== 'object') return result;
  for (const section of CONFIG_SECTIONS) {
    const raw = (stored as Record<string, unknown>)[section];
    if (!raw) continue;
    const { clean } = sanitizeSection(section, raw);
    Object.assign(result[section], clean);
  }
  return result;
}
