/** Written by devtools/takes/ledger.mjs from the takes ledger: cut G's take per shot (default), and every take an assembly may use, by id (TAKES_BY_ID). Don't edit; edit film.json and rerun. */
export default {
 "1": {
  "id": "g12",
  "file": "take-g12.mp4",
  "fps": 24
 },
 "2": {
  "id": "g21",
  "file": "take-g21.mp4",
  "fps": 24
 },
 "3": {
  "id": "g33",
  "file": "take-g33.mp4",
  "fps": 24
 },
 "4": {
  "id": "g41",
  "file": "take-g41.mp4",
  "fps": 24
 },
 "5": {
  "id": "g54",
  "file": "take-g54.mp4",
  "fps": 24
 },
 "6": {
  "id": "g65",
  "file": "take-g65.mp4",
  "fps": 24
 },
 "7": {
  "id": "g71",
  "file": "take-g71.mp4",
  "fps": 24,
  "speech": [
   0.65,
   3.12,
   4.14,
   7.09
  ]
 },
 "8": {
  "id": "g81",
  "file": "take-g81.mp4",
  "fps": 24,
  "speech": 1.35
 },
 "9": {
  "id": "g95",
  "file": "take-g95.mp4",
  "fps": 24,
  "speech": 3.37,
  "lead": {
   "frame": 24,
   "why": "his eyes lift and the small turn come at frames 31-49, before cut G's entry (aligned on his line at 3.37 s, the take enters at 3.12 s); entering at frame 24 shows them, over \"...I've been watching you\"",
   "cost": "shot 8 keeps 0.9 s of take 81 (2.1 s taken from it), so the Stranger's line plays mostly over William"
  }
 },
 "10": {
  "id": "g101",
  "file": "take-g101.mp4",
  "fps": 24,
  "speech": 0.68,
  "until": 0.785
 },
 "11": {
  "id": "g112",
  "file": "take-g112.mp4",
  "fps": 24,
  "speech": 1
 },
 "12": {
  "id": "g122",
  "file": "take-g122.mp4",
  "fps": 24,
  "speech": 1.36
 },
 "13": {
  "id": "g131",
  "file": "take-g131.mp4",
  "fps": 24
 },
 "14": {
  "id": "g141",
  "file": "take-g141.mp4",
  "fps": 24
 },
 "15": {
  "id": "g152",
  "file": "take-g152.mp4",
  "fps": 24,
  "speech": [
   0.62,
   3.05,
   4.56,
   9.48,
   12.97
  ]
 },
 "16": {
  "id": "g161",
  "file": "take-g161.mp4",
  "fps": 24,
  "speech": 0.04
 },
 "17": {
  "id": "g171",
  "file": "take-g171.mp4",
  "fps": 24,
  "speech": 0.33
 },
 "18": {
  "id": "g181",
  "file": "take-g181.mp4",
  "fps": 24,
  "speech": 0.15
 },
 "19": {
  "id": "g191",
  "file": "take-g191.mp4",
  "fps": 24,
  "speech": 0.64
 },
 "20": {
  "id": "g201",
  "file": "take-g201.mp4",
  "fps": 24,
  "speech": 0.02
 },
 "21": {
  "id": "g211",
  "file": "take-g211.mp4",
  "fps": 24
 },
 "22": {
  "id": "g223",
  "file": "take-g223.mp4",
  "fps": 24
 },
 "23": {
  "id": "g231",
  "file": "take-g231.mp4",
  "fps": 24
 },
 "24": {
  "id": "g241",
  "file": "take-g241.mp4",
  "fps": 24
 },
 "25": {
  "id": "g251",
  "file": "take-g251.mp4",
  "fps": 24
 },
 "26": {
  "id": "g262",
  "file": "take-g262.mp4",
  "fps": 24,
  "until": 0.75
 }
};
export const TAKES_BY_ID: Record<string, { id: string; shot: number; status: string; file: string; fps: number; speech?: number | number[]; offset?: number; for?: string[] }> = {
 "g12": {
  "id": "g12",
  "shot": 1,
  "status": "winner",
  "file": "take-g12.mp4",
  "fps": 24
 },
 "g13": {
  "id": "g13",
  "shot": 1,
  "status": "select",
  "file": "take-g13.mp4",
  "fps": 24,
  "offset": 4.7,
  "for": [
   "study"
  ]
 },
 "g14": {
  "id": "g14",
  "shot": 1,
  "status": "select",
  "file": "take-g14.mp4",
  "fps": 24,
  "for": [
   "study"
  ]
 },
 "g15": {
  "id": "g15",
  "shot": 1,
  "status": "select",
  "file": "take-g15.mp4",
  "fps": 24,
  "for": [
   "study (open=pan)"
  ]
 },
 "g21": {
  "id": "g21",
  "shot": 2,
  "status": "winner",
  "file": "take-g21.mp4",
  "fps": 24
 },
 "g33": {
  "id": "g33",
  "shot": 3,
  "status": "winner",
  "file": "take-g33.mp4",
  "fps": 24
 },
 "g41": {
  "id": "g41",
  "shot": 4,
  "status": "winner",
  "file": "take-g41.mp4",
  "fps": 24
 },
 "g54": {
  "id": "g54",
  "shot": 5,
  "status": "winner",
  "file": "take-g54.mp4",
  "fps": 24
 },
 "g64": {
  "id": "g64",
  "shot": 6,
  "status": "alternate",
  "file": "take-g64.mp4",
  "fps": 24
 },
 "g65": {
  "id": "g65",
  "shot": 6,
  "status": "winner",
  "file": "take-g65.mp4",
  "fps": 24
 },
 "g71": {
  "id": "g71",
  "shot": 7,
  "status": "winner",
  "file": "take-g71.mp4",
  "fps": 24,
  "speech": [
   0.65,
   3.12,
   4.14,
   7.09
  ]
 },
 "g81": {
  "id": "g81",
  "shot": 8,
  "status": "winner",
  "file": "take-g81.mp4",
  "fps": 24,
  "speech": 1.35
 },
 "g94": {
  "id": "g94",
  "shot": 9,
  "status": "alternate",
  "file": "take-g94.mp4",
  "fps": 24,
  "speech": 3.38
 },
 "g95": {
  "id": "g95",
  "shot": 9,
  "status": "winner",
  "file": "take-g95.mp4",
  "fps": 24,
  "speech": 3.37
 },
 "g101": {
  "id": "g101",
  "shot": 10,
  "status": "winner",
  "file": "take-g101.mp4",
  "fps": 24,
  "speech": 0.68
 },
 "g112": {
  "id": "g112",
  "shot": 11,
  "status": "winner",
  "file": "take-g112.mp4",
  "fps": 24,
  "speech": 1
 },
 "g122": {
  "id": "g122",
  "shot": 12,
  "status": "winner",
  "file": "take-g122.mp4",
  "fps": 24,
  "speech": 1.36
 },
 "g131": {
  "id": "g131",
  "shot": 13,
  "status": "winner",
  "file": "take-g131.mp4",
  "fps": 24
 },
 "g141": {
  "id": "g141",
  "shot": 14,
  "status": "winner",
  "file": "take-g141.mp4",
  "fps": 24
 },
 "g143": {
  "id": "g143",
  "shot": 14,
  "status": "select",
  "file": "take-g143.mp4",
  "fps": 24,
  "for": [
   "study"
  ]
 },
 "g152": {
  "id": "g152",
  "shot": 15,
  "status": "winner",
  "file": "take-g152.mp4",
  "fps": 24,
  "speech": [
   0.62,
   3.05,
   4.56,
   9.48,
   12.97
  ]
 },
 "g161": {
  "id": "g161",
  "shot": 16,
  "status": "winner",
  "file": "take-g161.mp4",
  "fps": 24,
  "speech": 0.04
 },
 "g162": {
  "id": "g162",
  "shot": 16,
  "status": "alternate",
  "file": "take-g162.mp4",
  "fps": 24,
  "speech": 0.85
 },
 "g171": {
  "id": "g171",
  "shot": 17,
  "status": "winner",
  "file": "take-g171.mp4",
  "fps": 24,
  "speech": 0.33
 },
 "g181": {
  "id": "g181",
  "shot": 18,
  "status": "winner",
  "file": "take-g181.mp4",
  "fps": 24,
  "speech": 0.15
 },
 "g182": {
  "id": "g182",
  "shot": 18,
  "status": "select",
  "file": "take-g182.mp4",
  "fps": 24,
  "for": [
   "b"
  ]
 },
 "g191": {
  "id": "g191",
  "shot": 19,
  "status": "winner",
  "file": "take-g191.mp4",
  "fps": 24,
  "speech": 0.64
 },
 "g201": {
  "id": "g201",
  "shot": 20,
  "status": "winner",
  "file": "take-g201.mp4",
  "fps": 24,
  "speech": 0.02
 },
 "g202": {
  "id": "g202",
  "shot": 20,
  "status": "select",
  "file": "take-g202.mp4",
  "fps": 24,
  "for": [
   "b"
  ]
 },
 "g211": {
  "id": "g211",
  "shot": 21,
  "status": "winner",
  "file": "take-g211.mp4",
  "fps": 24
 },
 "g223": {
  "id": "g223",
  "shot": 22,
  "status": "winner",
  "file": "take-g223.mp4",
  "fps": 24
 },
 "g231": {
  "id": "g231",
  "shot": 23,
  "status": "winner",
  "file": "take-g231.mp4",
  "fps": 24
 },
 "g232": {
  "id": "g232",
  "shot": 23,
  "status": "select",
  "file": "take-g232.mp4",
  "fps": 24,
  "for": [
   "c-stay-notebook"
  ]
 },
 "g241": {
  "id": "g241",
  "shot": 24,
  "status": "winner",
  "file": "take-g241.mp4",
  "fps": 24
 },
 "g251": {
  "id": "g251",
  "shot": 25,
  "status": "winner",
  "file": "take-g251.mp4",
  "fps": 24
 },
 "g262": {
  "id": "g262",
  "shot": 26,
  "status": "winner",
  "file": "take-g262.mp4",
  "fps": 24
 },
 "g263": {
  "id": "g263",
  "shot": 26,
  "status": "select",
  "file": "take-g263.mp4",
  "fps": 24,
  "for": [
   "study"
  ]
 }
};
