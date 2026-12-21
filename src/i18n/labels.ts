import { en } from './en';
import type { TranslationKey } from './en';
import { getLanguage, t } from './I18n';
import { SCENE_TEXT_TH } from './sceneText';

/** Translated anomaly name, or null for an unknown id. */
export function anomalyName(id: string | null | undefined): string | null {
  if (!id) return null;
  const key = `anomaly.${id}.name`;
  return key in en ? t(key as TranslationKey) : null;
}

/** Translated character name; unknown ids are returned as they are. */
export function characterName(id: string): string {
  const key = `character.${id}`;
  return key in en ? t(key as TranslationKey) : id;
}

/** MAP_002 room and corridor names (the English name in the layout is the source). */
export const AREA_NAMES_TH: Readonly<Record<string, string>> = {
  'Main Entrance': 'ทางเข้าหลัก',
  'Main Lobby': 'โถงหลัก',
  'Reception': 'ประชาสัมพันธ์',
  'Visitor Waiting Room': 'ห้องรอเยี่ยม',
  'Security Room': 'ห้องรักษาความปลอดภัย',
  'Patient Ward A': 'หอผู้ป่วย A',
  'Nurse Station': 'เคาน์เตอร์พยาบาล',
  'Patient Ward B': 'หอผู้ป่วย B',
  'Patient Room 01': 'ห้องผู้ป่วย 01',
  'Patient Room 02': 'ห้องผู้ป่วย 02',
  'Patient Room 03': 'ห้องผู้ป่วย 03',
  'Isolation Room': 'ห้องแยกโรค',
  'Emergency Room': 'ห้องฉุกเฉิน',
  'Operating Room': 'ห้องผ่าตัด',
  'Examination Room': 'ห้องตรวจ',
  'X-Ray Room': 'ห้องเอกซเรย์',
  'Pharmacy': 'ห้องยา',
  'Medical Storage': 'คลังเวชภัณฑ์',
  'Equipment Storage': 'ห้องเก็บอุปกรณ์',
  'Abandoned Treatment Room': 'ห้องรักษาร้าง',
  'Restricted Ward': 'หอผู้ป่วยเขตหวงห้าม',
  'Doctor Office': 'ห้องแพทย์',
  'Staff Room': 'ห้องพักเจ้าหน้าที่',
  'Staff Locker Room': 'ห้องล็อกเกอร์เจ้าหน้าที่',
  'Medical Records': 'ห้องเวชระเบียน',
  'Laundry Room': 'ห้องซักรีด',
  'Morgue': 'ห้องเก็บศพ',
  'Autopsy Room': 'ห้องชันสูตร',
  'Cold Storage': 'ห้องเย็น',
  'Maintenance Room': 'ห้องซ่อมบำรุง',
  'Main Corridor': 'ทางเดินหลัก',
  'Secondary Corridor': 'ทางเดินรอง',
};

export function areaLabel(name: string): string {
  return getLanguage() === 'th' ? (AREA_NAMES_TH[name] ?? name) : name;
}

/** Text to paint on a 3D prop in the current language (English text is the source). */
export function sceneText(text: string): string {
  return getLanguage() === 'th' ? (SCENE_TEXT_TH[text] ?? text) : text;
}

/** Font stack for painted text: Thai-capable fonts first, then any sans-serif. */
export const SCENE_FONT_FAMILY = '"Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif';
