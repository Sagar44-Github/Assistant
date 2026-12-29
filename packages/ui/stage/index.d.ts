/** One task as the building sees it. All of it is worked out before: the building never plans anything. */
export type SceneTask = {
  id: string;
  type: 'task' | 'goal';
  /** One window is five minutes. */
  min: number;
  /** One of the 27 scenes, see the design system, section 3. */
  scene: string;
  done: boolean;
  /** 0 to 1: how much of it is finished. */
  u: number;
  /** Finish by, in minutes since midnight. */
  by?: number;
  risk?: boolean;
};
export type Day = {
  /** Minutes since midnight. */
  now: number;
  tasks: SceneTask[];
  goals: SceneTask[];
  /** The brass line, in minutes. 0 hides it. */
  capacity: number;
  /** Found no room today: they wait at the door. */
  waiting: { id: string; scene: string }[];
  /** The next fixed thing, on the ground floor. */
  event: { id: string; scene: string } | null;
  late: boolean;
  offline: boolean;
  sick: boolean;
};
export type Building = {
  /** The day changed. On the first call the building is put up, floor by floor. */
  show(day: Day): Promise<void>;
  /** The free place on the screen, in pixels. The words lie around it on the dark part. */
  place(hole: { x: number; y: number; w: number; h: number }): void;
  /** Another page without this picture is open. */
  pause(yes: boolean): void;
  effects(level: 'full' | 'light'): void;
  stop(): void;
};
/** Throws when the device cannot draw 3D. Then the words are enough. */
export function createBuilding(host: HTMLElement, options?: { effects?: 'full' | 'light'; onTap?(id: string): void; /** The first room can be seen. */ onReady?(): void; onLost?(): void }): Building;
