export type Part = 'tuba' | 'boing' | 'hoot' | 'drums' | 'kazoo' | 'pluck' | 'whistle' | 'bells' | 'choir';
export interface Player {
  id: number;
  part: Part;
  /** 0 low … 1 high */
  pitch: number;
}
