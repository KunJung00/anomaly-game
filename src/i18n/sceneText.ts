/**
 * Text painted on 3D props (signs, screens, posters). Face content keeps its English text
 * (so anomaly patches and state checks are unchanged); this table gives the Thai text drawn
 * on the texture. Text without an entry (numbers, "- - - -") is drawn as it is.
 */
export const SCENE_TEXT_TH: Readonly<Record<string, string>> = {
  'ASHFORD CENTRAL': 'แอชฟอร์ด เซ็นทรัล',
  // AN002: the station name with a missing letter (Thai: the "ร" is missing).
  'ASHFORD CENTAL': 'แอชฟอร์ด เซ็นทัล',
  'STATION INFORMATION': 'ข้อมูลสถานี',
  'LINE 1  -  PLATFORM 1': 'สาย 1  -  ชานชาลา 1',
  'TICKETS  -  WAITING  -  RESTROOM': 'ตั๋ว  -  ที่พักคอย  -  ห้องน้ำ',
  'WAITING AREA': 'ที่พักคอย',
  'PLATFORM 1': 'ชานชาลา 1',
  'PLATFORM 2': 'ชานชาลา 2',
  'MAINTENANCE': 'ซ่อมบำรุง',
  'STAFF ONLY': 'เฉพาะเจ้าหน้าที่',
  'STATION ENTRANCE': 'ทางเข้าสถานี',
  'RESTROOM': 'ห้องน้ำ',
  'TICKETS': 'ตั๋ว',
  'TOUCH TO START': 'แตะเพื่อเริ่ม',
  'FARES': 'ค่าโดยสาร',
  'SINGLE': 'เที่ยวเดียว',
  'RETURN': 'ไป-กลับ',
  'DAY PASS': 'บัตรรายวัน',
  'NEXT TRAIN': 'ขบวนถัดไป',
  'PLATFORM 1   04:12': 'ชานชาลา 1   04:12',
  'PLATFORM 3   04:12': 'ชานชาลา 3   04:12',
  'CITY LINE': 'สายเมือง',
  'SERVICE STATUS': 'สถานะการเดินรถ',
  'ALL LINES RUNNING': 'ทุกสายเดินรถปกติ',
  'NO SIGNAL': 'ไม่มีสัญญาณ',
  'HIGH VOLTAGE': 'ไฟฟ้าแรงสูง',
  'KEEP CLEAR': 'ห้ามกีดขวาง',
  'EXIT': 'ทางออก',
  'EMERGENCY EXIT': 'ทางออกฉุกเฉิน',
  'MIND THE GAP': 'ระวังช่องว่าง',
  'Stay behind the yellow line': 'ยืนหลังเส้นสีเหลือง',
  'LOST & FOUND': 'ของหายและของที่พบ',
  'Ask at the ticket office': 'สอบถามที่ห้องจำหน่ายตั๋ว',
  'NO SMOKING': 'ห้ามสูบบุหรี่',
  'Fine applies in all areas': 'มีค่าปรับทุกพื้นที่',
  'Every 6 minutes at peak': 'ทุก 6 นาทีในชั่วโมงเร่งด่วน',
};
